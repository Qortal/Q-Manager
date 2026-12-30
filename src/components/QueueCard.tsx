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
import { keyOf } from '../files/types';
import { scrollStop, usePhoneLayout } from '../hub/frame';
import { AT_ONCE } from '../source/source';
import { canGoOn, goOn, isOpen, leaveRest, queue, type ItemState, type Job, type QueueItem } from '../state/queue';
import { sayWhy } from '../state/reasons';
import { sentences, someNames, t, type TextKey } from '../text';
import { GRAPHIC_CONTRAST, statusText } from '../theme/tone';
import { ProgressLine } from './common/ProgressLine';

const STATE_TEXT: Record<ItemState, TextKey> = { waiting: 'stateWaiting', sending: 'stateSending', done: 'stateDone', failed: 'stateFailed', unsure: 'stateUnsure' };
const DELETE_TEXT: Record<ItemState, TextKey> = { ...STATE_TEXT, done: 'stateGone', failed: 'stateNotGone' };
const STATE_ICON = { waiting: ScheduleOutlinedIcon, sending: UpgradeIcon, done: CheckCircleIcon, failed: ErrorOutlineOutlinedIcon, unsure: HelpOutlineOutlinedIcon } as const;

function Row({ item }: { item: QueueItem }) {
  const Icon = STATE_ICON[item.state];
  const color = item.state === 'done' ? statusText('success', GRAPHIC_CONTRAST) : item.state === 'failed' ? statusText('error', GRAPHIC_CONTRAST) : item.state === 'sending' ? 'primary.main' : 'text.secondary';
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 34 }}>
      <Icon aria-hidden sx={{ fontSize: 18, color, flexShrink: 0 }} />
      <Typography noWrap dir="auto" sx={{ flex: 1, minWidth: 0, fontSize: 14 }}>
        {item.entry.name}
      </Typography>
      <Typography noWrap sx={{ fontSize: 13, color: item.state === 'failed' ? statusText('error') : 'text.secondary', flexShrink: 0 }}>
        {t((item.job === 'delete' ? DELETE_TEXT : STATE_TEXT)[item.state])}
      </Typography>
    </Box>
  );
}

/** What becomes of the files that are added, or of those that are deleted. */
function lineFor(job: Job, all: readonly QueueItem[], running: boolean): string {
  const items = all.filter((i) => i.job === job);
  if (!items.length) return '';
  const done = items.filter((i) => i.state === 'done').length;
  const missing = items.length - done;
  if (!missing) return t(job === 'delete' ? 'deleted' : 'queueDone', { n: done });
  if (running) return t(job === 'delete' ? 'queueDeleting' : 'queueRunning', { i: done + 1, all: items.length });
  return t(job === 'delete' ? 'queueDeleteStuck' : 'queueStuck', { done, all: items.length, n: missing });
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
  // Where an older version goes afterwards, that is still to come.
  const part = (done + (at?.progress ?? 0)) / (items.length + missing.filter((i) => i.instead).length);
  const reasons = [...new Set(missing.flatMap((i) => (i.reason ? [sayWhy(i.reason, i.said)] : [])))];
  // What was on its way when the app was closed can only be looked up, not sent once more.
  const more = missing.some(canGoOn) ? 'goOn' : missing.some((i) => i.state === 'unsure') ? 'lookAgain' : null;
  const looking = running && missing.length > 0 && !missing.some((i) => i.state === 'waiting' || i.state === 'sending');
  const title = looking ? t('queueLooking') : [lineFor('add', items, running), lineFor('delete', items, running)].filter(Boolean).join(' · ');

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
            <Typography noWrap dir="auto" sx={{ mt: 0.75, fontSize: 13, color: 'text.secondary' }}>
              {at.entry.name}
            </Typography>
          ) : null}
          <Typography sx={{ mt: 0.25, fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>{t('queueKeepOpen')}</Typography>
        </Box>
      ) : null}
      <Collapse in={openList} unmountOnExit>
        <Box component="ul" ref={scrollStop} aria-label={t('queue')} sx={{ listStyle: 'none', m: 0, px: 2, pt: 0, pb: 1.5, maxHeight: 'min(240px, 35dvh)', overflowY: 'auto' }}>
          {items.map((i) => (
            <Row key={keyOf(i.entry)} item={i} />
          ))}
        </Box>
      </Collapse>
      {stuck ? (
        <Box sx={{ px: 2, pb: 1.5 }}>
          {openList ? null : <Typography sx={{ fontSize: 13.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{someNames(missing.map((i) => i.entry.name))}</Typography>}
          <Typography sx={{ fontSize: 13.5, lineHeight: 1.45, color: 'text.secondary' }}>
            {sentences([...reasons, more === 'goOn' ? t('queueStuckBody') : ''])}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
            {more ? (
              <Button variant="contained" onClick={() => void goOn()} sx={{ minHeight: 44 }}>
                {t(more)}
              </Button>
            ) : null}
            <Button color="inherit" onClick={leaveRest} sx={{ minHeight: 44, color: 'text.secondary' }}>
              {t(!more ? 'close' : missing.every((i) => i.job === 'delete') ? 'keepRest' : 'stopQueue')}
            </Button>
          </Box>
        </Box>
      ) : null}
    </Paper>
  );
}
