"use client";

import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "../ui/Button";

type State = "off" | "starting" | "on" | "INSECURE" | "DENIED" | "MISSING" | "BUSY" | "UNKNOWN";

const problems: Record<Exclude<State, "off" | "starting" | "on">, [title: string, help: string]> = {
  INSECURE: ["The camera needs a secure address", "Open this page over https:// and try again."],
  DENIED: ["Camera access is blocked", "Allow the camera for this site in the browser's settings, then try again."],
  MISSING: ["No camera was found", "Connect one, or use a phone."],
  BUSY: ["The camera is in use", "Close any other app or tab that is using it, then try again."],
  UNKNOWN: ["The camera couldn't be started", "Try again, or reload the page."],
};

const problemOf = (error: unknown): State => {
  switch (error instanceof Error ? error.name : "") {
    case "NotAllowedError": case "SecurityError": return "DENIED";
    case "NotFoundError": case "OverconstrainedError": return "MISSING";
    case "NotReadableError": case "AbortError": return "BUSY";
    default: return "UNKNOWN";
  }
};

/** Shows the camera and reports every code it reads, including the same one again and again while it is held up. */
export function QRScanner({ onCode, busy }: { onCode: (text: string) => void; busy: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<State>("off");
  const [wanted, setWanted] = useState(false);
  const report = useEffectEvent(onCode);

  useEffect(() => {
    if (!wanted) return;
    let left = false;
    let controls: IScannerControls | undefined;
    const fail = (error: unknown) => {
      if (left) return;
      setState(problemOf(error));
      setWanted(false);
    };
    void (async () => {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        if (left || !video.current) return;
        const reader = new BrowserQRCodeReader(undefined, { delayBetweenScanAttempts: 120, delayBetweenScanSuccess: 300 });
        controls = await reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } }, video.current, (result) => {
          if (result && !left) report(result.getText());
        });
        // The page may have been left while permission was being asked for.
        if (left) controls.stop();
        else setState("on");
      } catch (error) {
        fail(error);
      }
    })();
    return () => {
      left = true;
      controls?.stop();
    };
  }, [wanted]);

  const start = () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setState("INSECURE");
    setState("starting");
    setWanted(true);
  };
  const stop = () => { setWanted(false); setState("off"); };
  const problem = state !== "off" && state !== "starting" && state !== "on" ? problems[state] : undefined;

  return (
    <div>
      <div className="relative aspect-square w-full overflow-hidden rounded-card bg-obsidian text-white sm:aspect-[4/3]">
        <video ref={video} muted playsInline aria-label="Camera" className={state === "on" ? "size-full object-cover" : "invisible size-full"} />
        {state === "on" ? (
          <>
            {/* Where to hold the code. Everything around it is dimmed by one large shadow. */}
            <div aria-hidden className="absolute top-1/2 left-1/2 aspect-square h-[64%] -translate-1/2 rounded-[22px] border-[3px] border-white shadow-[0_0_0_100vmax_rgb(5_5_5/0.45)]" />
            <p aria-hidden className="absolute inset-x-0 bottom-4 text-center font-medium">{busy ? "Checking the pass" : "Hold the QR code inside the frame"}</p>
          </>
        ) : (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            {problem ? (
              <div role="alert">
                <CameraOff size={34} className="mx-auto" aria-hidden />
                <p className="mt-4 text-xl font-semibold">{problem[0]}</p>
                <p className="mx-auto mt-1 mb-6 max-w-[38ch] text-silver">{problem[1]}</p>
                <Button variant="inverse" onClick={start}>Try again</Button>
              </div>
            ) : state === "starting" ? (
              <p role="status" className="text-lg">Waiting for the camera. Allow access if the browser asks.</p>
            ) : (
              <div>
                <Camera size={34} className="mx-auto" aria-hidden />
                <p className="mx-auto mt-4 mb-6 max-w-[34ch]">Passes are read on this device. No picture is stored or sent.</p>
                <Button variant="inverse" size="lg" onClick={start}>Start camera</Button>
              </div>
            )}
          </div>
        )}
      </div>
      {state === "on" && <Button variant="secondary" className="mt-3" onClick={stop}>Stop camera</Button>}
    </div>
  );
}
