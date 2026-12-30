/** What every lazily loaded view gets from the viewer. */
export interface ViewProps {
  blob: Blob;
  name: string;
  onSave: () => void;
  /** somebody else's file: a PDF's very large pictures are left out */
  fromSomeoneElse?: boolean;
}
