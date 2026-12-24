import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { useEdgeSwipeBack } from '../useEdgeSwipeBack';

function createTouchEvent(type: string, clientX: number, clientY: number) {
  const touch = { clientX, clientY } as Touch;
  const evt = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
  Object.defineProperty(evt, 'touches', {
    value: type === 'touchend' || type === 'touchcancel' ? [] : [touch],
  });
  return evt;
}

describe('useEdgeSwipeBack', () => {
  let backSpy: ReturnType<typeof vi.fn>;
  let currentPath: string;

  beforeEach(() => {
    vi.useFakeTimers();
    backSpy = vi.fn();
    currentPath = '/category/zhidkosti';
    window.history.replaceState({ back: '/' }, '', '/category/zhidkosti');
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  function mountHarness(enabledVal = true) {
    const Comp = defineComponent({
      setup() {
        const contentEl = ref<HTMLElement | null>(null);
        const enabled = ref(enabledVal);
        const routerMock = {
          back: backSpy,
          currentRoute: ref({ path: currentPath }),
        } as any;
        useEdgeSwipeBack({ router: routerMock, enabled, contentEl });
        return { contentEl };
      },
      template: '<div ref="contentEl" class="content"></div>',
    });
    return mount(Comp);
  }

  it('triggers router.back() on horizontal edge swipe from left edge', () => {
    const wrapper = mountHarness(true);
    window.dispatchEvent(createTouchEvent('touchstart', 12, 200));
    window.dispatchEvent(createTouchEvent('touchmove', 90, 204));
    window.dispatchEvent(createTouchEvent('touchmove', 160, 206));
    window.dispatchEvent(createTouchEvent('touchend', 160, 206));

    vi.advanceTimersByTime(200);
    expect(backSpy).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('triggers router.back() on horizontal swipe from anywhere on screen', () => {
    const wrapper = mountHarness(true);
    window.dispatchEvent(createTouchEvent('touchstart', 180, 300));
    window.dispatchEvent(createTouchEvent('touchmove', 250, 304));
    window.dispatchEvent(createTouchEvent('touchmove', 340, 306));
    window.dispatchEvent(createTouchEvent('touchend', 340, 306));

    vi.advanceTimersByTime(200);
    expect(backSpy).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('ignores swipe starting inside data-no-swipe-back element', () => {
    const wrapper = mountHarness(true);
    const carousel = document.createElement('div');
    carousel.setAttribute('data-no-swipe-back', '');
    document.body.appendChild(carousel);

    const startEvt = createTouchEvent('touchstart', 180, 300);
    Object.defineProperty(startEvt, 'target', { value: carousel });
    window.dispatchEvent(startEvt);
    window.dispatchEvent(createTouchEvent('touchmove', 340, 305));
    window.dispatchEvent(createTouchEvent('touchend', 340, 305));

    vi.advanceTimersByTime(200);
    expect(backSpy).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('does not trigger on root route /', () => {
    currentPath = '/';
    const wrapper = mountHarness(true);
    window.dispatchEvent(createTouchEvent('touchstart', 10, 200));
    window.dispatchEvent(createTouchEvent('touchmove', 160, 205));
    window.dispatchEvent(createTouchEvent('touchend', 160, 205));

    vi.advanceTimersByTime(200);
    expect(backSpy).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('cancels gesture on vertical scroll', () => {
    const wrapper = mountHarness(true);
    window.dispatchEvent(createTouchEvent('touchstart', 10, 200));
    window.dispatchEvent(createTouchEvent('touchmove', 14, 240));
    window.dispatchEvent(createTouchEvent('touchmove', 160, 245));
    window.dispatchEvent(createTouchEvent('touchend', 160, 245));

    vi.advanceTimersByTime(200);
    expect(backSpy).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('does not trigger when a modal dialog is open', () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    document.body.appendChild(dialog);

    const wrapper = mountHarness(true);
    window.dispatchEvent(createTouchEvent('touchstart', 10, 200));
    window.dispatchEvent(createTouchEvent('touchmove', 160, 205));
    window.dispatchEvent(createTouchEvent('touchend', 160, 205));

    vi.advanceTimersByTime(200);
    expect(backSpy).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
