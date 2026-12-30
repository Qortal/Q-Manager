import type { ReactNode } from 'react';
import { List, ListItem, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, MenuList, Popover, type PopoverVirtualElement } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { usePhoneLayout } from '../../hub/frame';
import { lineEnd, lineStart, t } from '../../text';
import { statusText } from '../../theme/tone';
import { BottomSheet } from './BottomSheet';

export interface ActionMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  /** destructive: drawn in the error colour */
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface ActionMenuProps {
  anchorEl: HTMLElement | PopoverVirtualElement | null;
  open: boolean;
  onClose: () => void;
  items: ActionMenuItem[];
  title?: string;
  /** the list's id, for the opening button's aria-controls */
  id?: string;
  /** above the items, for a search field: it takes the first focus */
  header?: ReactNode;
  /** opens down and right from the anchor, for a menu at the pointer */
  atPointer?: boolean;
}

/**
 * The paper of a desktop popup menu, as a labelled landmark: a menu lives in a portal outside the
 * page's landmarks, and screen-reader users find it by region (axe "region").
 */
export function menuPaperProps(label: string) {
  return { role: 'region', 'aria-label': label } as const;
}

/**
 * The size of a popup menu's items (any MenuItem, a Select's options too): 44 px on phones and
 * touch screens, 40 px with a mouse. MUI's item sets min-height 'auto' from its sm breakpoint up
 * (36 px drawn), and that rule beats a plain minHeight, so the 40 goes under that same key; the
 * touch rule comes after it and wins on a touch screen 600 px or wider.
 */
export function menuItemSizes(theme: Theme) {
  return {
    minHeight: 44,
    [theme.breakpoints.up('sm')]: { minHeight: 40 },
    '@media (pointer: coarse)': { minHeight: 44 },
  };
}

/**
 * A row's actions: a menu at the ⋮ button on desktop (arrow keys move, Escape closes), a bottom
 * sheet on phones (a list of buttons, each in its own list item).
 */
export function ActionMenu({ anchorEl, open, onClose, items, title, id, header, atPointer }: ActionMenuProps) {
  const phone = usePhoneLayout();
  const pick = (item: ActionMenuItem) => {
    onClose();
    item.onClick();
  };
  // The error tone checked at 4.5:1 as text on the menu's paper in every theme (statusTone).
  const tone = (item: ActionMenuItem) => (item.danger ? { color: statusText('error'), '& .MuiListItemIcon-root': { color: statusText('error') } } : {});

  if (phone) {
    return (
      <BottomSheet open={open} onClose={onClose} title={title}>
        {header}
        <List id={id} aria-label={title ?? t('actions')} disablePadding>
          {items.map((item) => (
            <ListItem key={item.key} disablePadding>
              <ListItemButton disabled={item.disabled} onClick={() => pick(item)} sx={{ minHeight: 48, borderRadius: 1, ...tone(item) }}>
                {item.icon ? <ListItemIcon>{item.icon}</ListItemIcon> : null}
                <ListItemText primary={item.label} />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </BottomSheet>
    );
  }

  const menuItems = items.map((item) => (
    <MenuItem
      key={item.key}
      disabled={item.disabled}
      onClick={() => pick(item)}
      sx={(theme) => ({ minWidth: 200, ...menuItemSizes(theme), ...tone(item) })}
    >
      {item.icon ? <ListItemIcon>{item.icon}</ListItemIcon> : null}
      <ListItemText>{item.label}</ListItemText>
    </MenuItem>
  ));

  // A field can't sit inside a menu's list for a screen reader, so a header goes above the list.
  if (header) {
    return (
      <Popover
        anchorEl={anchorEl}
        open={open && !!anchorEl}
        onClose={onClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: lineEnd() }}
        transformOrigin={{ vertical: 'top', horizontal: lineEnd() }}
        slotProps={{ paper: menuPaperProps(title ?? t('actions')) }}
      >
        <div
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown') return;
            e.preventDefault();
            e.currentTarget.parentElement?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
          }}
          style={{ position: 'sticky', top: 0, zIndex: 1 }}
        >
          {header}
        </div>
        <MenuList id={id} aria-label={title ?? t('actions')}>
          {menuItems}
        </MenuList>
      </Popover>
    );
  }

  return (
    <Menu
      anchorEl={anchorEl}
      open={open && !!anchorEl}
      onClose={onClose}
      anchorOrigin={atPointer ? { vertical: 'top', horizontal: 'left' } : { vertical: 'bottom', horizontal: lineEnd() }}
      transformOrigin={{ vertical: 'top', horizontal: atPointer ? lineStart() : lineEnd() }}
      slotProps={{ list: { id, 'aria-label': title ?? t('actions'), dense: false }, paper: menuPaperProps(title ?? t('actions')) }}
    >
      {menuItems}
    </Menu>
  );
}
