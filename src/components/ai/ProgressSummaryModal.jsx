import { useState } from 'react';
import { Modal } from '../common/Modal';
import { useToast } from '../../hooks/useToast';
import { AiWriteButton } from './AiWriteButton';

/** Project page: an AI-drafted progress summary the leader or staff can edit and copy into a message or report. */
export function ProgressSummaryModal({ open, onClose, project }) {
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [text, setText] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Summary copied.');
    } catch {
      toast.error("Couldn't copy – select the text and copy it yourself.");
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Progress summary"
      size="lg"
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" onClick={copy} disabled={!text.trim()}><i className="bi bi-clipboard" /> Copy</button>
        </>
      )}
    >
      <p className="small tn-muted">Drafted from this project's tasks: statuses, deadlines and who they're assigned to (first names only). Check it before you share it.</p>
      <label htmlFor="ps-notes" className="form-label">Anything to add? <span className="tn-faint">(optional)</span></label>
      <input id="ps-notes" className="form-control mb-3" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. The demo server moved to the lab machine." />
      <AiWriteButton className="btn btn-outline-primary mb-3" label={text ? 'Write again' : 'Draft summary'} request={() => ({ kind: 'progress_summary', projectId: project.id, text: notes })} onDraft={setText} />
      <textarea id="ps-text" aria-label="Summary" className="form-control" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder="The draft appears here." />
      <p className="small-xs tn-faint mt-2 mb-0"><i className="bi bi-stars" /> Written by AI (Claude). It can make mistakes.</p>
    </Modal>
  );
}
