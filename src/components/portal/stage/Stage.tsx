"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";
import { stage } from "./stage";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

/** No 3D here: slots show their still picture instead. */
const without = () => document.documentElement.classList.add("no-stage");

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    without();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The one canvas behind every page of the portal, so what is in it moves on from page to page.
 * It is fetched the first time a slot comes near the screen: someone who only opens their
 * ticket at the door never waits for it.
 */
export function Stage() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      stage.reduced = query.matches;
      stage.wake();
    };
    sync();
    query.addEventListener("change", sync);
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    let asked = false;
    stage.want = () => {
      if (asked) return;
      asked = true;
      const gl = saving ? null : document.createElement("canvas").getContext("webgl2");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      if (gl) setOn(true);
      else without();
    };
    return () => {
      query.removeEventListener("change", sync);
      stage.want = () => {};
    };
  }, []);
  return on ? <Guard><Scene /></Guard> : null;
}
