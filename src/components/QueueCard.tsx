import { useState } from 'react';
import { Box, Button, Collapse, IconButton, Paper, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import HelpOutlineOutlinedIcon from '@mui/icons-material/HelpOutlineOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import UpgradeIcon from '@mui/icons-material/Upgrade';
import { scrollStop, usePhoneLayout } from '../hub/frame';
import { AT_ONCE } from '../source/source';
import { canGoOn, goOn, isOpen, leaveRest, queue, type ItemState, type QueueItem } from '../state/queue';
import { sayWhy } from '../state/reasons';
import { someNames, t, type TextKey } from '../text';
import { GRAPHIC_CONTRAST, statusText } from '../theme/tone';
import { ProgressLine } from './common/ProgressLine';

const STATE_TEXT: Record<ItemState, TextKey> = { waiting: 'stateWaiting', sending: 'stateSending', done: 'stateDone', failed: 'stateFailed', unsure: 'stateUnsure' };
const STATE_ICON = { waiting: ScheduleOutlinedIcon, sending: UpgradeIcon, done: CheckCircleIcon, failed: ErrorOutlineOutlinedIcon, unsure: HelpOutlineOutlinedIcon } as const;

function Row({ item }: { item: QueueItem }) {
  const Icon = STATE_ICON[item.state];
  const color = item.state === 'done' ? statusText('success', GRAPHIC_CONTRAST) : item.state === 'failed' ? statusText('error', GRAPHIC_CONTRAST) : item.state === 'sending' ? 'primary.main' : 'text.secondary';
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 34 }}>
      <Icon aria-hidden sx={{ fontSize: 18, color, flexShrink: 0 }} />
      <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 14 }}>
        {item.entry.name}
      </Typography>
      <Typography noWrap sx={{ fontSize: 13, color: item.state === 'failed' ? statusText('error') : 'text.secondary', flexShrink: 0 }}>
        {t(STATE_TEXT[item.state])}
      </Typography>
    </Box>
  );
}

/** The files on their way: how far, which one didn't get through, and one button to go on. */
export function QueueCard() {
  const { items, running, waits } = queue.use((q) => q);
  const [openList, setOpenList] = useState(false);
  const phone = usePhoneLayout();
  if (!items.length) return null;

  const done = items.filter((i) => i.state === 'done').length;
  const missing = items.filter(isOpen);
  const stuck = !running && missing.length > 0;
  const at = items.find((i) => i.state === 'sending');
  const part = (done + (at?.progress ?? 0)) / items.length;
  const reasons = [...new Set(missing.flatMap((i) => (i.reason ? [sayWhy(i.reason, i.said)] : [])))];
  // What was on its way when the app was closed can only be looked up, not sent once more.
  const more = missing.some(canGoOn) ? 'goOn' : missing.some((i) => i.state === 'unsure') ? 'lookAgain' : null;
  const title = running ? t('queueRunning', { i: Math.min(done + 1, items.length), all: items.length }) : stuck ? t('queueStuck', { done, all: items.length, n: missing.length }) : t('queueDone', { n: done });

  return (
    <Paper component="section" aria-label={t('queue')} elevation={8} sx={{ alignSelf: 'flex-end', width: phone ? 'calc(100% - 16px)' : 380, m: phone ? 1 : 2, borderRadius: 2.5, border: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: 2, pr: 0.5, minHeight: 48 }}>
        <Typography role="status" sx={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 650, lineHeight: 1.35, py: 1 }}>
          {title}
        </Typography>
        <IconButton aria-label={t(openList ? 'hideQueue' : 'showQueue')} aria-expanded={openList} onClick={() => setOpenList(!openList)} sx={{ width: 44, height: 44 }}>
          {openList ? <ExpandMoreIcon /> : <ExpandLessIcon />}
        </IconButton>
        {running || stuck ? null : (
          <IconButton aria-label={t('close')} onClick={leaveRest} sx={{ width: 44, height: 44 }}>
            <CloseIcon />
          </IconButton>
        )}
      </Box>
      {running ? (
        <Box sx={{ px: 2, pb: 1.5 }}>
          <ProgressLine value={part} label={title} />
          {waits ? (
            <Typography role="status" sx={{ mt: 0.75, fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>
              {t('queueWaits', { most: AT_ONCE })}
            </Typography>
          ) : at && !openList ? (
            <Typography noWrap sx={{ mt: 0.75, fontSize: 13, color: 'text.secondary' }}>
              {at.entry.name}
            </Typography>
          ) : null}
          <Typography sx={{ mt: 0.25, fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>{t('queueKeepOpen')}</Typography>
        </Box>
      ) : null}
      <Collapse in={openList} unmountOnExit>
        <Box component="ul" ref={scrollStop} aria-label={t('queue')} sx={{ listStyle: 'none', m: 0, px: 2, pt: 0, pb: 1.5, maxHeight: 'min(240px, 35dvh)', overflowY: 'auto' }}>
          {items.map((i) => (
            <Row key={i.entry.id} item={i} />
          ))}
        </Box>
      </Collapse>
      {stuck ? (
        <Box sx={{ px: 2, pb: 1.5 }}>
          {openList ? null : <Typography sx={{ fontSize: 13.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{someNames(missing.map((i) => i.entry.name))}</Typography>}
          <Typography sx={{ fontSize: 13.5, lineHeight: 1.45, color: 'text.secondary' }}>
            {[...reasons, more === 'goOn' ? t('queueStuckBody') : ''].filter(Boolean).join(' ')}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
            {more ? (
              <Button variant="contained" onClick={() => void goOn()} sx={{ minHeight: 44 }}>
                {t(more)}
              </Button>
            ) : null}
            <Button color="inherit" onClick={leaveRest} sx={{ minHeight: 44, color: 'text.secondary' }}>
              {t(more ? 'stopQueue' : 'close')}
            </Button>
          </Box>
        </Box>
      ) : null}
    </Paper>
  );
}
