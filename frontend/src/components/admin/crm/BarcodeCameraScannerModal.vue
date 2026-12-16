<template>
  <Teleport to="body">
    <Transition name="cam-fade">
      <div
        v-if="isOpen"
        class="cam-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Сканирование штрихкода камерой"
      >
        <video
          ref="videoRef"
          class="cam-video"
          playsinline
          muted
          autoplay
        />

        <!-- Верхняя панель: заголовок, фонарик, закрыть -->
        <header class="cam-topbar">
          <div class="cam-title">
            <CameraIcon class="cam-title-icon" aria-hidden="true" />
            <span>Сканер штрихкода</span>
          </div>
          <div class="cam-top-actions">
            <button
              v-if="torchSupported"
              type="button"
              class="cam-icon-btn"
              :class="{ 'cam-icon-btn--active': torchOn }"
              :aria-label="torchOn ? 'Выключить фонарик' : 'Включить фонарик'"
              :title="torchOn ? 'Выключить фонарик' : 'Включить фонарик'"
              @click="toggleTorch"
            >
              <BoltIcon aria-hidden="true" />
            </button>
            <button
              type="button"
              class="cam-icon-btn"
              aria-label="Закрыть камеру"
              title="Закрыть"
              @click="close"
            >
              <XMarkIcon aria-hidden="true" />
            </button>
          </div>
        </header>

        <!-- Рамка прицела -->
        <div v-if="!cameraError" class="cam-stage">
          <div class="cam-reticle">
            <i class="cam-corner cam-corner--tl" />
            <i class="cam-corner cam-corner--tr" />
            <i class="cam-corner cam-corner--bl" />
            <i class="cam-corner cam-corner--br" />
            <span class="cam-laser" aria-hidden="true" />
          </div>
          <p class="cam-hint">
            {{ starting ? 'Включаем камеру…' : 'Наведите камеру на штрихкод клиента' }}
          </p>
        </div>

        <!-- Ошибка доступа к камере -->
        <div v-else class="cam-error-card" role="alert">
          <p class="cam-error-title">Не удалось включить камеру</p>
          <p class="cam-error-text">{{ cameraError }}</p>
          <div class="cam-error-actions">
            <button type="button" class="cam-btn cam-btn--primary" @click="startCamera">
              Попробовать снова
            </button>
            <button type="button" class="cam-btn cam-btn--ghost" @click="close">
              Закрыть
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { BoltIcon, CameraIcon, XMarkIcon } from "@heroicons/vue/24/outline";

const props = defineProps<{
  isOpen: boolean;
}>();

const emit = defineEmits<{
  close: [];
  detected: [code: string];
}>();

const videoRef = ref<HTMLVideoElement | null>(null);
const starting = ref(false);
const cameraError = ref("");
const torchSupported = ref(false);
const torchOn = ref(false);

let mediaStream: MediaStream | null = null;
let rafId: number | null = null;
let zxingStop: (() => void) | null = null;
let detectedOnce = false;
let sessionToken = 0;

function stopCamera() {
  sessionToken += 1;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (zxingStop) {
    try {
      zxingStop();
    } catch {
      // ignore
    }
    zxingStop = null;
  }
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
    mediaStream = null;
  }
  if (videoRef.value) {
    videoRef.value.srcObject = null;
  }
  torchSupported.value = false;
  torchOn.value = false;
  starting.value = false;
}

function handleDetected(raw: string) {
  const cleaned = String(raw || "").trim();
  if (!cleaned || detectedOnce) return;
  detectedOnce = true;
  try {
    navigator.vibrate?.(60);
  } catch {
    // ignore
  }
  stopCamera();
  emit("detected", cleaned);
}

function close() {
  stopCamera();
  emit("close");
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    close();
  }
}

async function toggleTorch() {
  const track = mediaStream?.getVideoTracks()?.[0];
  if (!track) return;
  const next = !torchOn.value;
  try {
    await track.applyConstraints({
      advanced: [{ torch: next } as MediaTrackConstraintSet],
    });
    torchOn.value = next;
  } catch {
    torchSupported.value = false;
  }
}

async function startNativeDetector(video: HTMLVideoElement, token: number) {
  const BarcodeDetectorCtor = (window as any).BarcodeDetector;
  if (!BarcodeDetectorCtor) return false;
  try {
    const detector = new BarcodeDetectorCtor({
      formats: ["code_128", "code_39", "ean_13", "ean_8", "qr_code"],
    });
    const scanLoop = async () => {
      if (token !== sessionToken || detectedOnce) return;
      if (video.readyState >= 2) {
        try {
          const barcodes = await detector.detect(video);
          if (barcodes?.length && barcodes[0]?.rawValue) {
            handleDetected(barcodes[0].rawValue);
            return;
          }
        } catch {
          // frame decode error — continue
        }
      }
      rafId = requestAnimationFrame(() => {
        void scanLoop();
      });
    };
    rafId = requestAnimationFrame(() => {
      void scanLoop();
    });
    return true;
  } catch {
    return false;
  }
}

async function startZxingFallback(video: HTMLVideoElement, token: number) {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import("@zxing/browser"),
    import("@zxing/library"),
  ]);
  if (token !== sessionToken || detectedOnce || !mediaStream) return;
  const hints = new Map();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.QR_CODE,
  ]);
  const reader = new BrowserMultiFormatReader(hints, {
    delayBetweenScanAttempts: 120,
    delayBetweenScanSuccess: 300,
  });
  const controls = await reader.decodeFromStream(mediaStream, video, (result) => {
    if (token !== sessionToken || detectedOnce) return;
    if (result) {
      const text = result.getText();
      if (text) handleDetected(text);
    }
  });
  if (token !== sessionToken) {
    controls.stop();
    return;
  }
  zxingStop = () => controls.stop();
}

async function startCamera() {
  stopCamera();
  detectedOnce = false;
  cameraError.value = "";
  starting.value = true;
  const token = sessionToken;

  if (!navigator.mediaDevices?.getUserMedia) {
    starting.value = false;
    cameraError.value = "Камера недоступна в этом браузере или требуется HTTPS-соединение.";
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    if (token !== sessionToken) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    mediaStream = stream;

    const track = stream.getVideoTracks()[0];
    const caps = typeof track?.getCapabilities === "function" ? (track.getCapabilities() as any) : null;
    torchSupported.value = Boolean(caps?.torch);

    await nextTick();
    const video = videoRef.value;
    if (!video || token !== sessionToken) return;
    video.srcObject = stream;
    await video.play();
    starting.value = false;

    const usedNative = await startNativeDetector(video, token);
    if (!usedNative && token === sessionToken) {
      await startZxingFallback(video, token);
    }
  } catch (err: any) {
    if (token !== sessionToken) return;
    starting.value = false;
    const name = String(err?.name || "");
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      cameraError.value = "Доступ к камере запрещён. Разрешите камеру в настройках браузера и повторите.";
    } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      cameraError.value = "Камера на устройстве не найдена.";
    } else {
      cameraError.value = err?.message || "Не удалось запустить камеру.";
    }
  }
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      document.addEventListener("keydown", onKeydown);
      void startCamera();
    } else {
      document.removeEventListener("keydown", onKeydown);
      stopCamera();
    }
  },
);

onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKeydown);
  stopCamera();
});
</script>

<style scoped>
.cam-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: #060b16;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
}

.cam-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cam-topbar {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(env(safe-area-inset-top, 0px) + 14px) 16px 14px;
  background: linear-gradient(180deg, rgba(6, 11, 22, 0.78) 0%, rgba(6, 11, 22, 0) 100%);
  color: #fff;
}

.cam-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
}

.cam-title-icon {
  width: 20px;
  height: 20px;
}

.cam-top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cam-icon-btn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.56);
  backdrop-filter: blur(8px);
  color: #fff;
  cursor: pointer;
}

.cam-icon-btn svg {
  width: 20px;
  height: 20px;
}

.cam-icon-btn--active {
  background: #185dff;
  border-color: #60a5fa;
}

.cam-stage {
  position: relative;
  z-index: 2;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: 20px;
  pointer-events: none;
}

.cam-reticle {
  position: relative;
  width: min(86vw, 340px);
  height: 150px;
  border-radius: 18px;
  box-shadow: 0 0 0 9999px rgba(6, 11, 22, 0.52);
}

.cam-corner {
  position: absolute;
  width: 24px;
  height: 24px;
  border: 3px solid #38bdf8;
}

.cam-corner--tl { top: -2px; left: -2px; border-right: 0; border-bottom: 0; border-top-left-radius: 16px; }
.cam-corner--tr { top: -2px; right: -2px; border-left: 0; border-bottom: 0; border-top-right-radius: 16px; }
.cam-corner--bl { bottom: -2px; left: -2px; border-right: 0; border-top: 0; border-bottom-left-radius: 16px; }
.cam-corner--br { bottom: -2px; right: -2px; border-left: 0; border-top: 0; border-bottom-right-radius: 16px; }

.cam-laser {
  position: absolute;
  left: 12px;
  right: 12px;
  top: 50%;
  height: 2px;
  border-radius: 2px;
  background: linear-gradient(90deg, transparent, #38bdf8, #ef4444, #38bdf8, transparent);
  box-shadow: 0 0 12px rgba(56, 189, 248, 0.85);
  animation: cam-scan 2s ease-in-out infinite;
}

@keyframes cam-scan {
  0%, 100% { transform: translateY(-42px); opacity: 0.7; }
  50% { transform: translateY(42px); opacity: 1; }
}

.cam-hint {
  margin: 0;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.72);
  color: #f8fafc;
  font-size: 13px;
  font-weight: 600;
  text-align: center;
}

.cam-error-card {
  position: relative;
  z-index: 2;
  margin: auto 16px;
  max-width: 380px;
  align-self: center;
  padding: 20px;
  border-radius: 18px;
  background: #fff;
  color: #081b4b;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
}

.cam-error-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}

.cam-error-text {
  margin: 8px 0 0;
  font-size: 13px;
  color: #425778;
  line-height: 1.45;
}

.cam-error-actions {
  margin-top: 16px;
  display: flex;
  gap: 8px;
}

.cam-btn {
  flex: 1;
  height: 40px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.cam-btn--primary {
  border: 0;
  background: linear-gradient(100deg, #05b8ff, #185dff);
  color: #fff;
}

.cam-btn--ghost {
  border: 1px solid #dce8fa;
  background: #f7fbff;
  color: #233e70;
}

.cam-fade-enter-active,
.cam-fade-leave-active {
  transition: opacity 0.18s ease;
}
.cam-fade-enter-from,
.cam-fade-leave-to {
  opacity: 0;
}
</style>
