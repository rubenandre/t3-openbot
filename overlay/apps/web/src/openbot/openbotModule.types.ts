import type {
  OpenBotAvatarMountOptions,
  OpenBotBridge,
  OpenBotChartMountOptions,
  OpenBotMountedView,
  OpenBotMountOptions,
  OpenBotPlushMountOptions,
  OpenBotSettingsMountOptions,
} from "./openbot-api.types";

export interface OpenBotModule {
  createOpenBotBridge(options?: { readonly apiBaseUrl?: string }): OpenBotBridge;
  mountOpenBotView(shadowRoot: ShadowRoot, options: OpenBotMountOptions): OpenBotMountedView;
  mountOpenBotSettings(
    frame: HTMLIFrameElement,
    options: OpenBotSettingsMountOptions,
  ): OpenBotMountedView;
  mountOpenBotAvatar(
    container: HTMLElement,
    options: OpenBotAvatarMountOptions,
  ): { dispose(): void };
  mountOpenBotPlush(container: HTMLElement, options: OpenBotPlushMountOptions): { dispose(): void };
  /** Null when the text does not describe a chart. */
  mountOpenBotChart(
    container: HTMLElement,
    options: OpenBotChartMountOptions,
  ): { dispose(): void } | null;
  dashboardPageDocument(html: string, colorScheme: "light" | "dark", run: boolean): string;
  /** The web address a dashboard page asked to open, or null for any other message. */
  dashboardPageLink(message: unknown): string | null;
  mailDocument(
    html: string,
    showRemote: boolean,
  ): { readonly html: string; readonly remote: boolean };
  /** Marks the pictures inside a mail document that `mailPicture` has to fill in. */
  readonly MAIL_PICTURE_ATTRIBUTE: string;
}
