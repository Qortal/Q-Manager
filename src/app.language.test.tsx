import { act, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { file, open, openOnQdn } from './test/openApp';
import { setWidth } from './test/setup';
import { keyNo, seal } from './test/world';
import { speak } from './text/language';

const change = (code: string) => act(() => speak(code));

describe('when Hub changes its language', () => {
  it('says everything anew, and an open window keeps what was typed', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    await user.type(within(await screen.findByRole('dialog', { name: 'New folder' })).getByRole('textbox', { name: 'Name' }), 'Harbour');
    await change('de');
    const dialog = screen.getByRole('dialog', { name: 'Neuer Ordner' });
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Harbour');
    await user.click(within(dialog).getByRole('button', { name: 'Erstellen' }));
    expect(await screen.findByRole('button', { name: 'Den Ordner Harbour öffnen' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Meine Dateien');
    expect(screen.getByRole('button', { name: 'Garden plan.pdf öffnen' })).toBeVisible();
    // Nothing English is left over: a folder, a day, a button.
    expect(screen.queryByText(/Folders|Today|Yesterday|items?$|Search|Order/)).toBeNull();
    await change('en');
    expect(screen.getByRole('button', { name: 'Open the folder Harbour' })).toBeVisible();
  });

  it('opens and leaves windows in the new one, on a phone as well', async () => {
    setWidth(360);
    const user = await open();
    await change('fi');
    await user.click(screen.getByRole('button', { name: 'Lisää: Garden plan.pdf' }));
    await user.click(await screen.findByRole('button', { name: 'Tiedot' }));
    const details = await screen.findByRole('dialog', { name: 'Tiedot' });
    expect(details).toHaveTextContent('Kuka tahansa Qortalissa voi avata sen.');
    await change('ar');
    expect(screen.getByRole('dialog', { name: 'التفاصيل' })).toHaveTextContent('يمكن لأي شخص على Qortal فتحه.');
  });

  it('calls a sealed file whose name nobody knows by its new word', async () => {
    const nameless = { service: 'DOCUMENT_PRIVATE', owner: 'Mara Lind', id: 'pvt-q-manager-nobodyKnow', data: seal.withKey('a text that is longer than anything that was deleted', keyNo(5)) };
    await openOnQdn({ things: [nameless] });
    expect(file('Private file')).toBeVisible();
    await change('de');
    expect(screen.getByRole('button', { name: 'Private Datei öffnen' })).toBeVisible();
  });
});
