// The one place for colours, fonts and corner sizes. Built on Astryx's neutral theme.
// After editing run `npm run theme`, which rewrites portal.css and portal.js beside this file.
// Each colour is [light, dark]. The emails use the same blue and slate (api/email_templates).
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

const colors = {
  blue: "#2563eb",
  blue_dark: "#1d4ed8",
  blue_soft: "#dbeafe",
  ink: "#0f172a",
  slate: "#475569",
  line: "#e2e8f0",
  page: "#eef2f7",
  white: "#ffffff",
  green: "#15803d",
  amber: "#b45309",
  red: "#b91c1c",
};

const font = '"Figtree Variable", system-ui, -apple-system, "Segoe UI", sans-serif';

export const portalTheme = defineTheme({
  name: "portal",
  extends: neutralTheme,
  tokens: {
    "--color-accent": [colors.blue, "#60a5fa"],
    "--color-accent-muted": [colors.blue_soft, "#1e3a8a"],
    "--color-text-accent": [colors.blue_dark, "#93c5fd"],
    "--color-icon-accent": [colors.blue, "#60a5fa"],
    "--color-on-accent": [colors.white, colors.ink],
    "--color-text-primary": [colors.ink, "#f1f5f9"],
    "--color-text-secondary": [colors.slate, "#94a3b8"],
    "--color-border": [colors.line, "#1f2937"],
    "--color-success": [colors.green, "#4ade80"],
    "--color-warning": [colors.amber, "#fbbf24"],
    "--color-error": [colors.red, "#f87171"],
    "--color-background-body": [colors.page, "#0b1120"],
    "--color-background-surface": [colors.white, "#111827"],
    "--color-background-card": [colors.white, "#111827"],
    "--font-family-body": font,
    "--font-family-heading": font,
    "--radius-element": "0.5rem",
    "--radius-container": "0.75rem",
  },
});
