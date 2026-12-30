import { useState, type ReactNode } from 'react';
import { Badge, Box, Button, IconButton, List, ListItem, ListItemButton, ListSubheader, Menu, MenuItem, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { usePhoneLayout } from '../hub/frame';
import { lineEnd } from '../text';
import { menuItemSizes, menuPaperProps } from './common/ActionMenu';
import { BottomSheet } from './common/BottomSheet';

export interface ChoiceGroup {
  title: string;
  choices: { key: string; label: string; on: boolean; pick: () => void }[];
}

const check = (on: boolean): ReactNode => <CheckIcon aria-hidden sx={{ fontSize: 20, ml: 'auto', color: 'primary.main', visibility: on ? 'visible' : 'hidden' }} />;

/** One of several, in one or more groups: a menu with a mouse, a sheet on a phone. */
export function Choices({ label, groups, icon, text, marked = false }: { label: string; groups: ChoiceGroup[]; icon?: ReactNode; /** shown on the button, instead of the icon */ text?: string; /** something is not as usual */ marked?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const phone = usePhoneLayout();
  const close = () => setAnchor(null);
  const common = { 'aria-haspopup': 'menu', 'aria-expanded': !!anchor, onClick: (e: { currentTarget: HTMLElement }) => setAnchor(e.currentTarget) } as const;
  const several = groups.length > 1;
  return (
    <>
      {text ? (
        <Button {...common} color="inherit" aria-label={`${label}: ${text}`} endIcon={<ExpandMoreIcon />} sx={{ minHeight: 40, px: 1.25, flexShrink: 0, maxWidth: 260, fontWeight: 500, fontSize: 14, color: marked ? 'primary.main' : 'text.secondary', '& .MuiButton-endIcon': { ml: 0.25 } }}>
          <Typography component="span" noWrap sx={{ fontSize: 'inherit', fontWeight: 'inherit' }}>
            {text}
          </Typography>
        </Button>
      ) : (
        <IconButton {...common} aria-label={label} title={label} sx={{ width: 44, height: 44, color: 'text.secondary' }}>
          <Badge variant="dot" color="primary" invisible={!marked} anchorOrigin={{ vertical: 'top', horizontal: lineEnd() }}>
            {icon}
          </Badge>
        </IconButton>
      )}
      {phone ? (
        <BottomSheet open={!!anchor} onClose={close} title={several ? undefined : label}>
          {groups.map((g) => (
            <Box key={g.title} sx={{ pb: 1 }}>
              {several ? <Typography component="h2" sx={{ px: 2, pt: 1, pb: 0.5, fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>{g.title}</Typography> : null}
              <List aria-label={g.title} disablePadding>
                {g.choices.map((c) => (
                  <ListItem key={c.key} disablePadding>
                    <ListItemButton
                      aria-pressed={c.on}
                      onClick={() => {
                        c.pick();
                        close();
                      }}
                      sx={{ minHeight: 46, borderRadius: 1, fontWeight: c.on ? 650 : 400 }}
                    >
                      {c.label}
                      {check(c.on)}
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
            </Box>
          ))}
        </BottomSheet>
      ) : (
        <Menu anchorEl={anchor} open={!!anchor} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: lineEnd() }} transformOrigin={{ vertical: 'top', horizontal: lineEnd() }} slotProps={{ list: { 'aria-label': label }, paper: { ...menuPaperProps(label), sx: { maxHeight: 420 } } }}>
          {groups.flatMap((g, i) => [
            ...(several
              ? [
                  <ListSubheader key={g.title} role="presentation" sx={{ bgcolor: 'background.paper', lineHeight: 1.4, pt: i ? 1.5 : 0.5, pb: 0.5, fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>
                    {g.title}
                  </ListSubheader>,
                ]
              : []),
            ...g.choices.map((c) => (
              <MenuItem
                key={`${g.title}/${c.key}`}
                role="menuitemradio"
                aria-checked={c.on}
                onClick={() => {
                  c.pick();
                  close();
                }}
                sx={(theme) => ({ minWidth: 200, gap: 2, fontWeight: c.on ? 650 : 400, ...menuItemSizes(theme) })}
              >
                {c.label}
                {check(c.on)}
              </MenuItem>
            )),
          ])}
        </Menu>
      )}
    </>
  );
}
