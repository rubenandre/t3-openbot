import { useGT, useMessages } from "gt-react";
import { DownloadIcon, FileIcon, ImageIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import { requestConfirmDialog } from "../confirmDialog";
import { ExpandedImageDialog } from "../components/chat/ExpandedImageDialog";
import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { useClientSettings } from "../hooks/useSettings";
import { formatBytes } from "../lib/formatBytes";
import { formatDayAwareTimestamp } from "../timestampFormat";
import {
  OpenBotLoaded,
  OpenBotPage,
  OpenBotRows,
  OpenBotSection,
  showOpenBotError,
} from "./OpenBotPanel";
import { useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotOwner,
  OpenBotSnapshot,
  OpenBotStoredFile,
} from "./openbot-api.types";

/** Thumbnails come from the full picture, so only small ones among the newest are fetched. */
const THUMBNAIL_COUNT = 24;
const THUMBNAIL_BYTES = 2 * 1024 * 1024;

export function OpenBotFilesPanel({
  bridge,
  snapshot,
  owner,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly owner: OpenBotOwner;
}) {
  const gt = useGT();
  const [shown, setShown] = useState<{ src: string; name: string; mimeType: string } | null>(null);
  const files = useOpenBotData(
    `${snapshot.activeHostId}:${owner.kind}:${owner.id}`,
    snapshot.changes.files,
    () => bridge.features.listFiles(owner),
  );
  return (
    <OpenBotPage>
      <OpenBotSection title={gt`Files`}>
        <OpenBotLoaded source={files} empty={gt`Files you send and files it makes appear here.`}>
          {(items) => (
            <OpenBotRows>
              {items.map((file, index) => (
                <FileRow
                  key={file.id}
                  bridge={bridge}
                  file={file}
                  thumbnail={index < THUMBNAIL_COUNT && file.size <= THUMBNAIL_BYTES}
                  onShow={(src) => setShown({ src, name: file.name, mimeType: file.mimeType })}
                  onDeleted={files.reload}
                />
              ))}
            </OpenBotRows>
          )}
        </OpenBotLoaded>
      </OpenBotSection>
      {shown ? (
        <ExpandedImageDialog
          preview={{ images: [shown], index: 0 }}
          onClose={() => setShown(null)}
        />
      ) : null}
    </OpenBotPage>
  );
}

function FileRow({
  bridge,
  file,
  thumbnail,
  onShow,
  onDeleted,
}: {
  readonly bridge: OpenBotBridge;
  readonly file: OpenBotStoredFile;
  readonly thumbnail: boolean;
  readonly onShow: (src: string) => void;
  readonly onDeleted: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(file.url);
  const { id, name } = file;
  const image = file.kind === "image";
  const time = formatDayAwareTimestamp(file.createdAt, format, undefined, undefined, m);
  const size = formatBytes(file.size);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the image bytes from the OpenBot server once
  useEffect(() => {
    if (!image || !thumbnail || url) return;
    let disposed = false;
    void bridge.loadAttachment(id).then((loaded) => {
      if (loaded && !disposed) setUrl(bridge.attachmentUrl(id));
    });
    return () => {
      disposed = true;
    };
  }, [bridge, id, image, thumbnail, url]);

  const open = async () => {
    if (busy) return;
    if (url && image) return onShow(url);
    setBusy(true);
    try {
      if (image && (await bridge.loadAttachment(id))) {
        const loaded = bridge.attachmentUrl(id);
        setUrl(loaded);
        if (loaded) onShow(loaded);
      } else await bridge.saveAttachment(id);
    } catch (error) {
      showOpenBotError(gt`Could not open ${{ name }}`, error);
    }
    setBusy(false);
  };
  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await bridge.saveAttachment(id);
    } catch (error) {
      showOpenBotError(gt`Could not download ${{ name }}`, error);
    }
    setBusy(false);
  };
  const remove = async () => {
    const sure = await requestConfirmDialog(
      gt`Delete ${{ name }} from the server? It cannot be brought back.`,
      { variant: "destructive" },
    );
    if (!sure) return;
    try {
      await bridge.features.deleteFile(id);
      onDeleted();
    } catch (error) {
      showOpenBotError(gt`Could not delete ${{ name }}`, error);
    }
  };

  return (
    <li className="group/row flex items-center gap-1 py-1.5 ps-2 pe-2">
      <button
        type="button"
        onClick={() => void open()}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md p-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/60 bg-muted/40 text-muted-foreground">
          {busy ? (
            <Spinner size="sm" />
          ) : image && url ? (
            <img src={url} alt="" className="size-full object-cover" />
          ) : image ? (
            <ImageIcon className="size-4" />
          ) : (
            <FileIcon className="size-4" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{name}</span>
          <span className="block truncate text-xs text-muted-foreground tabular-nums">
            {file.fromUser ? gt`${{ size }} · ${{ time }} · from you` : `${size} · ${time}`}
          </span>
        </span>
      </button>
      <span className="flex shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100">
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Download ${{ name }}`}
          onClick={() => void download()}
        >
          <DownloadIcon />
        </Button>
        {file.deletable ? (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-destructive"
            aria-label={gt`Delete ${{ name }}`}
            onClick={() => void remove()}
          >
            <Trash2Icon />
          </Button>
        ) : null}
      </span>
    </li>
  );
}
