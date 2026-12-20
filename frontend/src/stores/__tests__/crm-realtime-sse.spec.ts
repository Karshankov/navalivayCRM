import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useCrmStore } from "@/stores/crm";

/**
 * Realtime (SSE) для CRM: startRealtime берёт тикет, открывает EventSource и
 * подаёт события в applyOrderPollSummary; недоступность SSE деградирует к
 * обычному polling; stopRealtime закрывает соединение.
 */

let eventSourceInstances: FakeEventSource[] = [];

class FakeEventSource {
  static instances = () => eventSourceInstances;
  static reset = () => { eventSourceInstances = []; };

  url: string;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  listeners = new Map<string, ((event: { data: string }) => void)[]>();

  constructor(url: string) {
    this.url = url;
    eventSourceInstances.push(this);
  }

  addEventListener(type: string, listener: (event: { data: string }) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type)!.push(listener);
  }

  close() {
    this.closed = true;
  }

  emit(payload: unknown, type = "summary") {
    const listeners = this.listeners.get(type) || [];
    for (const listener of listeners) {
      listener({ data: JSON.stringify(payload) });
    }
  }

  fail() {
    this.onerror?.();
  }
}

function stubTicketFetch(ticket: string | null) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/events/ticket") && (init?.method || "GET").toUpperCase() === "POST") {
      if (!ticket) throw new Error("network down");
      return new Response(JSON.stringify({ ticket }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/orders/poll-summary")) {
      return new Response(JSON.stringify({ newOrderIds: ["ord_poll_1"], actionRequiredIds: [], sample: { epoch: "server-1", sequence: 2 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/low-stock-groups/summary")) {
      return new Response(JSON.stringify({ hasAny: false, count: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("crm realtime SSE", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    FakeEventSource.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("берёт тикет и открывает EventSource с ним в query", async () => {
    stubTicketFetch("ticket-abc");
    vi.stubGlobal("EventSource", FakeEventSource);

    const crmStore = useCrmStore();
    crmStore.startRealtime();
    await vi.waitFor(() => {
      expect(FakeEventSource.instances()).toHaveLength(1);
    });

    const source = FakeEventSource.instances()[0];
    expect(source.url).toContain("/api/admin/crm/events?ticket=ticket-abc");
    expect(source.closed).toBe(false);

    crmStore.stopRealtime();
    expect(source.closed).toBe(true);
  });

  it("событие summary по SSE обновляет счётчики заказов как poll", async () => {
    stubTicketFetch("ticket-abc");
    vi.stubGlobal("EventSource", FakeEventSource);

    const crmStore = useCrmStore();
    crmStore.startRealtime();
    await vi.waitFor(() => {
      expect(FakeEventSource.instances()).toHaveLength(1);
    });

    const source = FakeEventSource.instances()[0];
    source.emit({ newOrderIds: ["ord_sse_1", "ord_sse_2"], actionRequiredIds: [] });

    await vi.waitFor(() => {
      expect(crmStore.newOrdersCount).toBe(2);
    });
    crmStore.stopRealtime();
  });

  it("продолжает опрашивать сервер и запрашивать тикеты после серии ошибок", async () => {
    const fetchMock = stubTicketFetch(null);
    vi.stubGlobal("EventSource", FakeEventSource);

    const crmStore = useCrmStore();
    crmStore.startRealtime();

    await vi.advanceTimersByTimeAsync(95_000);

    // EventSource так и не открыт.
    expect(FakeEventSource.instances()).toHaveLength(0);
    // Polling продолжает работать: следующий тик опрашивает poll-summary.
    const pollCalls = fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("/orders/poll-summary"));
    expect(pollCalls).toHaveLength(7);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/events/ticket"))).toHaveLength(6);
    crmStore.stopRealtime();
  });

  it("ошибка соединения: переподключение с новым тикетом, не 401-цикл", async () => {
    let ticketSeq = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/events/ticket") && (init?.method || "GET").toUpperCase() === "POST") {
        ticketSeq += 1;
        return new Response(JSON.stringify({ ticket: `ticket-${ticketSeq}` }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/orders/poll-summary")) {
        return new Response(JSON.stringify({ newOrderIds: [], actionRequiredIds: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/low-stock-groups/summary")) {
        return new Response(JSON.stringify({ hasAny: false, count: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", FakeEventSource);

    const crmStore = useCrmStore();
    crmStore.startRealtime();
    await vi.waitFor(() => {
      expect(FakeEventSource.instances()).toHaveLength(1);
    });

    // Поток уже работал и отключил опрос. После разрыва опрашиваем сразу.
    const first = FakeEventSource.instances()[0];
    first.emit({ newOrderIds: [], actionRequiredIds: [] });
    fetchMock.mockClear();
    first.fail();
    expect(crmStore.autoRefreshEnabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/orders/poll-summary"), expect.anything());
    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => {
      expect(FakeEventSource.instances()).toHaveLength(2);
    });

    const second = FakeEventSource.instances()[1];
    expect(second.url).toContain("ticket-2");
    expect(FakeEventSource.instances()[0].closed).toBe(true);

    crmStore.stopRealtime();
    expect(second.closed).toBe(true);
  });

  it("heartbeat продлевает работу потока, а зависший поток закрывается и запускает опрос", async () => {
    const fetchMock = stubTicketFetch("ticket-abc");
    vi.stubGlobal("EventSource", FakeEventSource);

    const crmStore = useCrmStore();
    crmStore.startRealtime();
    await vi.waitFor(() => expect(FakeEventSource.instances()).toHaveLength(1));
    const source = FakeEventSource.instances()[0];
    source.emit({ newOrderIds: ["ord_poll_1"], actionRequiredIds: [] });
    fetchMock.mockClear();

    await vi.advanceTimersByTimeAsync(25_000);
    source.emit({}, "heartbeat");
    await vi.advanceTimersByTimeAsync(39_999);
    expect(source.closed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(source.closed).toBe(true);
    expect(crmStore.autoRefreshEnabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/orders/poll-summary"), expect.anything());
    crmStore.stopRealtime();
  });

  it("не сбрасывает счётчик по SSE-снимку старше уже принятого опроса", async () => {
    stubTicketFetch("ticket-abc");
    vi.stubGlobal("EventSource", FakeEventSource);

    const crmStore = useCrmStore();
    crmStore.startRealtime();
    await vi.waitFor(() => {
      expect(FakeEventSource.instances()).toHaveLength(1);
      expect(crmStore.newOrdersCount).toBe(1);
    });

    const source = FakeEventSource.instances()[0];
    source.emit({ newOrderIds: [], actionRequiredIds: [], sample: { epoch: "server-1", sequence: 1 } });
    expect(crmStore.newOrdersCount).toBe(1);
    source.emit({ newOrderIds: [], actionRequiredIds: [], sample: { epoch: "server-2", sequence: 1 } });
    expect(crmStore.newOrdersCount).toBe(0);
    crmStore.stopRealtime();
  });

  it("setAutoRefreshEnabled(false) останавливает и SSE, и polling", async () => {
    stubTicketFetch("ticket-abc");
    vi.stubGlobal("EventSource", FakeEventSource);

    const crmStore = useCrmStore();
    crmStore.startRealtime();
    await vi.waitFor(() => {
      expect(FakeEventSource.instances()).toHaveLength(1);
    });

    crmStore.setAutoRefreshEnabled(false);
    expect(FakeEventSource.instances()[0].closed).toBe(true);
  });
});
