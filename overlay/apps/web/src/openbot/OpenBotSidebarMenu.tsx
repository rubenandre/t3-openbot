import {
  CalendarClockIcon,
  LayoutDashboardIcon,
  MailIcon,
  SettingsIcon,
  SlidersHorizontal,
  StoreIcon,
} from "lucide-react";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";

import { Button } from "../components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemDetail,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../components/ui/menu";
import type { OpenBotCapabilities, OpenBotFolderSummary } from "./openbot-api.types";
import { itemKey, itemName, menuGroups, type SidebarItem } from "./sidebarItems";
import { useBotsInThreads } from "./useBotsInThreads";

export const SidebarLayout = Schema.Literals(["list", "tiles", "folder-strip", "folder-grid"]);
export type SidebarLayout = typeof SidebarLayout.Type;

/** OpenBot's screens first, then how the sidebar looks. Long choices open to the side. */
export function OpenBotSidebarMenu({
  capabilities,
  items,
  folders,
  hiddenItems,
  onHiddenItemsChange,
  layout,
  onLayoutChange,
  tileNames,
  onTileNamesChange,
  onNavigate,
}: {
  readonly capabilities: OpenBotCapabilities | null;
  readonly items: readonly SidebarItem[];
  readonly folders: readonly OpenBotFolderSummary[];
  readonly hiddenItems: readonly string[];
  readonly onHiddenItemsChange: (update: (current: readonly string[]) => string[]) => void;
  readonly layout: SidebarLayout;
  readonly onLayoutChange: (layout: SidebarLayout) => void;
  readonly tileNames: boolean;
  readonly onTileNamesChange: (shown: boolean) => void;
  readonly onNavigate: (search: Record<string, string>) => void;
}) {
  const gt = useGT();
  const botsInThreads = useBotsInThreads();
  const layouts: Readonly<Record<SidebarLayout, string>> = {
    list: gt`List`,
    tiles: gt`Tiles`,
    "folder-strip": gt`Folder strip`,
    "folder-grid": gt`Folder grid`,
  };
  const shown = items.filter((item) => !hiddenItems.includes(itemKey(item))).length;
  const total = items.length;
  const setShown = (keys: readonly string[], visible: boolean) =>
    onHiddenItemsChange((current) => {
      const others = current.filter((entry) => !keys.includes(entry));
      return visible ? others : [...others, ...keys];
    });

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`OpenBot menu`}
          />
        }
      >
        <SlidersHorizontal className="size-3.5" />
      </MenuTrigger>
      <MenuPopup align="end" className="w-56">
        {capabilities?.dashboard ? (
          <MenuItem onClick={() => onNavigate({ view: "dashboard" })}>
            <LayoutDashboardIcon />
            <T>Dashboard</T>
          </MenuItem>
        ) : null}
        {capabilities?.email ? (
          <MenuItem onClick={() => onNavigate({ view: "email" })}>
            <MailIcon />
            <T>Email</T>
          </MenuItem>
        ) : null}
        {capabilities?.calendar || capabilities?.workflows ? (
          <MenuItem onClick={() => onNavigate({})}>
            <CalendarClockIcon />
            <T>Up next</T>
          </MenuItem>
        ) : null}
        {capabilities?.installAgents || capabilities?.installSkills ? (
          <MenuItem onClick={() => onNavigate({ view: "marketplace" })}>
            <StoreIcon />
            <T>Marketplace</T>
          </MenuItem>
        ) : null}
        <MenuItem onClick={() => onNavigate({ view: "settings" })}>
          <SettingsIcon />
          <T>Settings</T>
        </MenuItem>
        <MenuSeparator />
        <MenuSub>
          <MenuSubTrigger>
            <T>Layout</T>
            <MenuItemDetail>{layouts[layout]}</MenuItemDetail>
          </MenuSubTrigger>
          <MenuSubPopup className="w-48">
            <MenuRadioGroup
              value={layout}
              onValueChange={(value: SidebarLayout) => onLayoutChange(value)}
            >
              {SidebarLayout.literals.map((value) => (
                <MenuRadioItem key={value} value={value}>
                  {layouts[value]}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
            {layout !== "list" ? (
              <>
                <MenuSeparator />
                <MenuCheckboxItem checked={tileNames} onCheckedChange={onTileNamesChange}>
                  <T>Names under tiles</T>
                </MenuCheckboxItem>
              </>
            ) : null}
          </MenuSubPopup>
        </MenuSub>
        <MenuSub>
          <MenuSubTrigger>
            <T>Show in sidebar</T>
            <MenuItemDetail>{shown === total ? gt`All` : `${shown}/${total}`}</MenuItemDetail>
          </MenuSubTrigger>
          <MenuSubPopup className="w-60">
            <MenuCheckboxItem
              checked={shown === total}
              onCheckedChange={(checked) => setShown(items.map(itemKey), checked)}
            >
              <T>All</T>
            </MenuCheckboxItem>
            {menuGroups(items, folders).map((group) => (
              <MenuGroup key={group.folder?.id ?? ""}>
                <MenuGroupLabel>{group.folder?.name ?? gt`No folder`}</MenuGroupLabel>
                {group.items.map((item) => (
                  <MenuCheckboxItem
                    key={itemKey(item)}
                    checked={!hiddenItems.includes(itemKey(item))}
                    onCheckedChange={(checked) => setShown([itemKey(item)], checked)}
                  >
                    <span className="block truncate">{itemName(item)}</span>
                  </MenuCheckboxItem>
                ))}
              </MenuGroup>
            ))}
          </MenuSubPopup>
        </MenuSub>
        {botsInThreads.available ? (
          <MenuCheckboxItem
            variant="switch"
            checked={botsInThreads.enabled}
            onCheckedChange={botsInThreads.setEnabled}
          >
            <T>@ bots in threads</T>
          </MenuCheckboxItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
