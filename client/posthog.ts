/* PostHog, loaded on its own after the page is idle. The slim build plus the analytics
   extensions (pageviews, page leaves, autocapture, heatmaps, web vitals) and session replay,
   whose recorder only downloads if replay is switched on in the project. */
import posthog from "posthog-js/dist/module.slim.js";
import { AnalyticsExtensions, SessionReplayExtensions } from "posthog-js/dist/extension-bundles.js";

export const start = (key: string, uiHost: string) => {
  posthog.init(key, {
    api_host: "/ph",
    ui_host: uiHost,
    defaults: "2026-01-30",
    // No cookies and nothing that outlives the tab: a visit is a session, closing the tab ends it.
    persistence: "sessionStorage",
    person_profiles: "identified_only",
    capture_pageview: true,
    capture_pageleave: true,
    __extensionClasses: { ...AnalyticsExtensions, ...SessionReplayExtensions },
  });
  return posthog;
};
