import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import PdfView from './PdfView';

const page = { getViewport: () => ({ width: 300, height: 400 }), render: () => ({ promise: Promise.resolve(), cancel: () => undefined }), cleanup: () => undefined };
vi.mock('../pdf/loadPdf', () => ({
  PdfOpenError: Error,
  openPdf: async () => ({ incomplete: false, doc: { numPages: 2, getPage: async (n: number) => (n === 1 ? Promise.reject(new Error('broken')) : page) } }),
}));

it('shows a PDF whose first page is broken, and says so on that page', async () => {
  render(<PdfView blob={new Blob(['%PDF-'])} name="Boat.pdf" onSave={() => undefined} />);
  expect(await screen.findByText('1 / 2')).toBeVisible();
  expect(await screen.findByText('This page could not be drawn.')).toBeVisible();
});
