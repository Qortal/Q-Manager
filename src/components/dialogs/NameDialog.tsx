import { useRef, useState, type FormEvent } from 'react';
import { Button, TextField, Typography } from '@mui/material';
import { endingOf } from '../../files/kinds';
import { cleanName, sameName } from '../../files/names';
import { closeDialog } from '../../state/view';
import { t } from '../../text';
import { ResponsiveDialog } from '../common/ResponsiveDialog';

/** One name to type: for a new folder, or a new name for a file or folder. */
export function NameDialog({ title, button, first = '', taken, body, onName }: { title: string; button: string; first?: string; /** names that are here already, without its own */ taken: readonly string[]; body?: string; onName: (name: string) => void }) {
  const [text, setText] = useState(first);
  const [error, setError] = useState('');
  const marked = useRef(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = cleanName(text);
    if (!name) return setError(t('nameMissing'));
    if (taken.some((other) => sameName(other) === sameName(name))) return setError(t('nameTaken'));
    onName(name);
    closeDialog();
  };

  return (
    <ResponsiveDialog
      open
      onClose={closeDialog}
      maxWidth="xs"
      title={title}
      actions={
        <>
          <Button color="inherit" onClick={closeDialog}>
            {t('cancel')}
          </Button>
          <Button variant="contained" type="submit" form="name-form">
            {button}
          </Button>
        </>
      }
    >
      <form id="name-form" onSubmit={submit} noValidate>
        <TextField
          autoFocus
          fullWidth
          label={t('name')}
          value={text}
          error={!!error}
          helperText={error || ' '}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
          }}
          onFocus={(e) => {
            // At the start, everything before the ending is marked, as on a disk. Later the cursor stays where it is.
            if (marked.current) return;
            marked.current = true;
            const ending = endingOf(first);
            e.target.setSelectionRange(0, ending ? first.length - ending.length - 1 : first.length);
          }}
          slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'off', spellCheck: false } }}
          sx={{ mt: 1 }}
        />
      </form>
      {body ? <Typography sx={{ fontSize: 13.5, lineHeight: 1.5, color: 'text.secondary' }}>{body}</Typography> : null}
    </ResponsiveDialog>
  );
}
