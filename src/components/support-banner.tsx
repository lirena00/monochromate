import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
import { BannerIcon } from "@/components/banner-icon";
import type { SupportData } from "@/types/support-data";
import {
  type BannerMessage,
  DEFAULT_BANNERS,
  loadBannerConfig,
} from "@/utils/banner-config";
import { bannerConfigCache, settings } from "@/utils/storage";

interface SupportBannerProps {
  onDismiss?: () => void;
}

const DONATION_TARGET = 75;
const STARS_TARGET = 150;
const BANNER_DURATION_MS = 4000;

interface BannerSlideProps {
  isActive: boolean;
  isLoading: boolean;
  message: BannerMessage;
  position: string;
  supportData: SupportData | undefined;
}

function BannerSlide({
  isActive,
  isLoading,
  message,
  position,
  supportData,
}: BannerSlideProps) {
  const isDonation = message.kind === "donations";
  const hasSupportProgress = isDonation || message.kind === "stars";
  const amount = isDonation
    ? (supportData?.donations.total ?? 0)
    : (supportData?.stars.count ?? 0);
  const target = isDonation ? DONATION_TARGET : STARS_TARGET;
  const progress = Math.min((amount / target) * 100, 100);

  return (
    <section
      aria-hidden={!isActive}
      aria-label={position}
      aria-roledescription="slide"
      className={`col-start-1 row-start-1 flex min-w-0 flex-col gap-2 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        isActive ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
      inert={!isActive}
    >
      <div className="flex items-center gap-2">
        <div className="shrink-0 text-neutral-700">
          <BannerIcon iconUrl={message.iconUrl} kind={message.kind} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-neutral-800 text-sm">
            {message.title}
          </h2>
          <p className="text-neutral-500 text-xs italic">{message.text}</p>
        </div>
        <button
          className="shrink-0 rounded-lg bg-neutral-800 px-3 py-2 text-white text-xs transition-colors hover:bg-neutral-900"
          onClick={() =>
            window.open(message.url, "_blank", "noopener,noreferrer")
          }
          type="button"
        >
          {message.cta}
        </button>
      </div>

      {hasSupportProgress && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="text-neutral-600 text-xs">
              {isDonation
                ? `$${amount.toFixed(2)} / $${target}`
                : `${amount} / ${target} stars`}
            </span>
            <div className="flex items-center gap-1">
              {progress >= 100 && (
                <Check className="text-green-600" size={12} />
              )}
              <span className="text-neutral-600 text-xs">
                {progress.toFixed(0)}%
              </span>
            </div>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200">
            {isLoading ? (
              <div className="h-full w-full animate-pulse bg-neutral-300" />
            ) : (
              <div
                className="h-full rounded-full bg-neutral-700 transition-all duration-500 ease-out"
                style={{ width: `${progress}%` }}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const SupportBanner: React.FC<SupportBannerProps> = ({ onDismiss }) => {
  const [rotation, setRotation] = useState(() => ({
    index: 0,
    cycles: DEFAULT_BANNERS.map(() => 0),
  }));
  const [isVisible, setIsVisible] = useState(true);
  const [isDocumentHidden, setIsDocumentHidden] = useState(document.hidden);
  const [supportData, setSupportData] = useState<SupportData | undefined>(
    undefined
  );
  const [isLoading, setIsLoading] = useState(true);
  const [messages, setMessages] = useState(DEFAULT_BANNERS);
  const currentMessage = rotation.index % messages.length;

  useEffect(() => {
    const updateVisibility = () => setIsDocumentHidden(document.hidden);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const loadBanners = async () => {
      const banners = await loadBannerConfig(
        bannerConfigCache,
        controller.signal
      );
      if (active) {
        setRotation((previous) => ({
          index: 0,
          cycles: banners.map((_, index) =>
            index === 0 ? previous.cycles[0] + 1 : 0
          ),
        }));
        setMessages(banners);
      }
    };
    loadBanners();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Load support data
  useEffect(() => {
    const loadSupportData = async () => {
      try {
        const currentSettings = await settings.getValue();
        setSupportData(currentSettings.support_data);
        setIsLoading(false);
      } catch (error) {
        console.error("Error loading support data:", error);
        setIsLoading(false);
      }
    };
    loadSupportData();
    const unwatch = settings.watch((newSettings) => {
      setSupportData(newSettings?.support_data);
    });
    return () => {
      unwatch();
    };
  }, []);

  // Check dismissal
  useEffect(() => {
    const checkDismissalState = async () => {
      try {
        const result = await browser.storage.local.get([
          "supportBannerDismissed",
          "supportBannerDismissedUntil",
        ]);
        if (
          result.supportBannerDismissed &&
          result.supportBannerDismissedUntil
        ) {
          const timeRemaining = result.supportBannerDismissedUntil - Date.now();
          if (timeRemaining > 0) {
            setIsVisible(false);
          } else {
            await browser.storage.local.remove([
              "supportBannerDismissed",
              "supportBannerDismissedUntil",
            ]);
            await browser.alarms.clear("SupportBannerDismissed");
          }
        }
      } catch (error) {
        console.error("Error checking support banner dismissal state:", error);
      }
    };
    checkDismissalState();
  }, []);

  const handleDismiss = async () => {
    setIsVisible(false);
    const dismissUntil = Date.now() + 1 * 24 * 60 * 60 * 1000;
    await browser.alarms.create("SupportBannerDismissed", {
      when: dismissUntil,
    });
    await browser.storage.local.set({
      supportBannerDismissed: true,
      supportBannerDismissedUntil: dismissUntil,
    });
    onDismiss?.();
  };

  const showMessage = (index: number) => {
    const nextIndex = (index + messages.length) % messages.length;
    setRotation((previous) => ({
      index: nextIndex,
      cycles: previous.cycles.map((cycle, messageIndex) =>
        messageIndex === nextIndex ? cycle + 1 : cycle
      ),
    }));
  };

  if (!isVisible) {
    return null;
  }

  return (
    <section
      aria-label="Support and announcements"
      aria-roledescription="carousel"
      className="banner-carousel relative rounded-xl border border-neutral-300 bg-neutral-100 p-4 transition-all hover:border-neutral-400"
    >
      {/* Dismiss button */}
      <button
        aria-label="Dismiss banner for 1 day"
        className="absolute top-0 right-0 rounded-tr-xl rounded-bl-lg bg-neutral-800 p-1 transition-colors hover:bg-neutral-900"
        onClick={handleDismiss}
        title="Dismiss for 1 day"
        type="button"
      >
        <X className="text-white" size={10} />
      </button>

      {/* The active pill is also the rotation clock, keeping its fill in sync. */}
      {messages.length > 1 && (
        <fieldset
          aria-label="Banner navigation"
          className="mb-2 flex items-center justify-center gap-0.5"
        >
          <button
            aria-controls="support-banner-message"
            aria-label="Previous banner"
            className="flex size-6 items-center justify-center rounded-full text-neutral-600 transition-colors hover:bg-neutral-200 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-neutral-700 focus-visible:outline-offset-2"
            onClick={() => showMessage(currentMessage - 1)}
            type="button"
          >
            <ChevronLeft aria-hidden="true" size={14} />
          </button>
          {messages.map((message, index) => (
            <button
              aria-controls="support-banner-message"
              aria-current={index === currentMessage ? "true" : undefined}
              aria-label={`Show banner ${index + 1}: ${message.title}`}
              className="flex size-6 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-neutral-700 focus-visible:outline-offset-2"
              key={message.id}
              onClick={() => showMessage(index)}
              type="button"
            >
              <span
                aria-hidden="true"
                className={`block h-1.5 shrink-0 overflow-hidden rounded-full bg-neutral-300 transition-[width] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                  index === currentMessage ? "w-7" : "w-1.5"
                }`}
              >
                <span
                  className={`banner-rotation-progress block h-full w-full origin-left rounded-full bg-neutral-700 transition-opacity duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    index === currentMessage ? "opacity-100" : "opacity-0"
                  }`}
                  key={rotation.cycles[index]}
                  onAnimationEnd={() => {
                    if (index === currentMessage) {
                      showMessage(currentMessage + 1);
                    }
                  }}
                  style={{
                    animationDuration: `${BANNER_DURATION_MS}ms`,
                    animationPlayState:
                      isDocumentHidden || index !== currentMessage
                        ? "paused"
                        : undefined,
                  }}
                />
              </span>
            </button>
          ))}
          <button
            aria-controls="support-banner-message"
            aria-label="Next banner"
            className="flex size-6 items-center justify-center rounded-full text-neutral-600 transition-colors hover:bg-neutral-200 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-neutral-700 focus-visible:outline-offset-2"
            onClick={() => showMessage(currentMessage + 1)}
            type="button"
          >
            <ChevronRight aria-hidden="true" size={14} />
          </button>
        </fieldset>
      )}

      {/* Message */}
      <div
        aria-atomic="true"
        aria-live="off"
        className="grid overflow-hidden"
        id="support-banner-message"
      >
        {messages.map((message, index) => (
          <BannerSlide
            isActive={index === currentMessage}
            isLoading={isLoading}
            key={message.id}
            message={message}
            position={`${index + 1} of ${messages.length}`}
            supportData={supportData}
          />
        ))}
      </div>
    </section>
  );
};

export default SupportBanner;
