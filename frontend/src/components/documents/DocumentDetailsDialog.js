import React, { useState } from 'react';
import {
  Alert, Badge, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, Grid,
  InputLabel, MenuItem, Select, Stack, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField,
  Typography, useMediaQuery
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { AttachFile, Edit, Email, PictureAsPdf } from '@mui/icons-material';
import { documentAPI, errorMessage } from '../../utils/api';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format';
import ApprovalPanel, { canActOnStep } from './ApprovalPanel';
import DocumentTasks from './DocumentTasks';
import EmailDialog from './EmailDialog';
import VersionHistory from './VersionHistory';

export const WORKFLOW_LABELS = {
  draft: 'Draft',
  pending: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
  archived: 'Archived'
};

export const workflowColor = (workflow) =>
  ({ approved: 'success', pending: 'warning', rejected: 'error', archived: 'default' }[workflow] || 'default');

export const PAYMENT_COLORS = { paid: 'success', 'partly paid': 'warning', unpaid: 'default' };

const LOCKED = ['approved', 'archived'];

function Detail({ label, children }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography sx={{ whiteSpace: 'pre-line' }}>{children}</Typography>
    </Box>
  );
}

function fieldText(field, value, currency) {
  if (field.type === 'date') return formatDate(value);
  if (field.type === 'number') return formatMoney(value, currency);
  return value;
}

export default function DocumentDetailsDialog({
  doc, typeDef, commonFields, user, colleagues, clients, companyName, onClose, onChanged, onEdit
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [tab, setTab] = useState('details');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [emailing, setEmailing] = useState(false);

  if (!doc || !typeDef) return null;

  const isManager = user.role === 'manager';
  const locked = LOCKED.includes(doc.workflow);
  const fields = [...typeDef.fields, ...commonFields].filter((f) => doc.template_fields[f.key] !== undefined && doc.template_fields[f.key] !== '');
  const myTurn = canActOnStep(doc.approval.find((s) => s.status === 'pending'), user);
  const client = clients.find((c) => c.id === doc.client_id);

  const run = async (action, fallback) => {
    setBusy(true);
    setError('');
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(err.response ? errorMessage(err, fallback) : err.message || fallback);
    } finally {
      setBusy(false);
    }
  };

  const setWorkflow = (changes) => run(
    () => documentAPI.updateWorkflow(doc.id, changes.workflow, changes.assignedTo, changes.dueDate),
    'Could not update the document'
  );

  const addComment = () => run(async () => {
    await documentAPI.addComment(doc.id, comment);
    setComment('');
  }, 'Could not add the comment');

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth fullScreen={fullScreen}>
      <DialogTitle>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" gap={2}>
          <Box minWidth={0}>
            <Typography variant="h6" noWrap>{doc.title}</Typography>
            <Typography variant="body2" color="text.secondary">
              {typeDef.heading} {doc.document_number} · {formatDate(doc.createdAt)} · {doc.createdBy}
              {doc.version > 1 && ` · revision ${doc.version}`}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {doc.payment && <Chip label={doc.payment.status} color={PAYMENT_COLORS[doc.payment.status]} variant="outlined" />}
            <Chip label={WORKFLOW_LABELS[doc.workflow] || doc.workflow} color={workflowColor(doc.workflow)} />
          </Stack>
        </Box>
      </DialogTitle>

      <Tabs value={tab} onChange={(_e, value) => setTab(value)} variant="scrollable" sx={{ px: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Tab value="details" label="Details" />
        <Tab value="approval" label={<Badge color="warning" variant="dot" invisible={!myTurn}>Approval</Badge>} />
        <Tab value="comments" label={`Comments (${doc.comments.length})`} />
        <Tab value="tasks" label="Tasks" />
        <Tab value="history" label="History" />
      </Tabs>

      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
        {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

        {tab === 'details' && (
          <>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <Detail label={typeDef.parties.to}>{doc.client_name || 'Walk-in customer'}</Detail>
              </Grid>
              {typeDef.pricing && (
                <Grid item xs={12} sm={6}>
                  <Detail label="Total">{formatMoney(doc.total_amount, doc.currency)}</Detail>
                  {doc.payment && doc.payment.paid > 0 && (
                    <Typography variant="body2" color="text.secondary">
                      Paid {formatMoney(doc.payment.paid, doc.currency)} · balance {formatMoney(doc.payment.balance, doc.currency)}
                    </Typography>
                  )}
                </Grid>
              )}
              {fields.map((field) => (
                <Grid item xs={12} sm={field.type === 'textarea' ? 12 : 6} key={field.key}>
                  <Detail label={field.label}>{fieldText(field, doc.template_fields[field.key], doc.currency)}</Detail>
                </Grid>
              ))}
              {doc.description && <Grid item xs={12}><Detail label="Internal description">{doc.description}</Detail></Grid>}
            </Grid>

            {doc.items.length > 0 && (
              <Box sx={{ overflowX: 'auto', mt: 3 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Description</TableCell>
                      <TableCell align="right">Qty</TableCell>
                      {typeDef.pricing && <TableCell align="right">Unit price</TableCell>}
                      {typeDef.pricing && <TableCell align="right">Amount</TableCell>}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {doc.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>{item.description}</TableCell>
                        <TableCell align="right">{item.quantity}</TableCell>
                        {typeDef.pricing && <TableCell align="right">{formatMoney(item.unit_price, doc.currency)}</TableCell>}
                        {typeDef.pricing && <TableCell align="right">{formatMoney(item.line_total, doc.currency)}</TableCell>}
                      </TableRow>
                    ))}
                    {typeDef.pricing && [['Subtotal', doc.subtotal], ['VAT', doc.tax_amount], ['Shipping', doc.shipping_amount]]
                      .filter(([, value]) => value > 0)
                      .map(([label, value]) => (
                        <TableRow key={label}>
                          <TableCell colSpan={3} align="right">{label}</TableCell>
                          <TableCell align="right">{formatMoney(value, doc.currency)}</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </Box>
            )}

            <Grid container spacing={2} sx={{ mt: 2 }}>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Assigned to</InputLabel>
                  <Select label="Assigned to" value={doc.assignedTo || ''} disabled={busy}
                    onChange={(e) => setWorkflow({ assignedTo: e.target.value || null })}>
                    <MenuItem value="">Nobody</MenuItem>
                    {colleagues.map((c) => <MenuItem key={c.id} value={c.id}>{c.username}</MenuItem>)}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Due date" type="date" size="small" fullWidth disabled={busy}
                  value={doc.dueDate ? doc.dueDate.slice(0, 10) : ''}
                  onChange={(e) => setWorkflow({ dueDate: e.target.value || null })}
                  InputLabelProps={{ shrink: true }} />
              </Grid>
            </Grid>
          </>
        )}

        {tab === 'approval' && (
          <>
            <ApprovalPanel
              doc={doc}
              user={user}
              busy={busy}
              onSubmit={() => run(() => documentAPI.submitForApproval(doc.id), 'Could not send for approval')}
              onApprove={(note) => run(() => documentAPI.approve(doc.id, note), 'Could not approve')}
              onReject={(note) => run(() => documentAPI.reject(doc.id, note), 'Could not reject')}
            />
            {isManager && (
              <Box display="flex" gap={1} mt={3}>
                {doc.workflow !== 'draft' && (
                  <Button size="small" disabled={busy} onClick={() => setWorkflow({ workflow: 'draft' })}>Reopen as draft</Button>
                )}
                {doc.workflow !== 'archived' && (
                  <Button size="small" disabled={busy} onClick={() => setWorkflow({ workflow: 'archived' })}>Archive</Button>
                )}
              </Box>
            )}
          </>
        )}

        {tab === 'comments' && (
          <>
            <Stack spacing={1} sx={{ mb: 2 }}>
              {doc.comments.length === 0 && <Typography color="text.secondary">No comments yet</Typography>}
              {doc.comments.map((c) => (
                <Box key={c.id} sx={{ p: 1.5, bgcolor: 'grey.50', borderRadius: 1 }}>
                  <Typography variant="caption" color="text.secondary">{c.username} · {formatDateTime(c.createdAt)}</Typography>
                  <Typography sx={{ whiteSpace: 'pre-line' }}>{c.text}</Typography>
                </Box>
              ))}
            </Stack>
            <Box display="flex" gap={1}>
              <TextField size="small" fullWidth placeholder="Add a comment" value={comment} onChange={(e) => setComment(e.target.value)} />
              <Button variant="outlined" onClick={addComment} disabled={busy || !comment.trim()}>Post</Button>
            </Box>
          </>
        )}

        {tab === 'tasks' && <DocumentTasks doc={doc} colleagues={colleagues} onError={setError} />}

        {tab === 'history' && <VersionHistory doc={doc} />}
      </DialogContent>

      <DialogActions sx={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
        <Box display="flex" gap={1} flexWrap="wrap">
          <Button startIcon={<PictureAsPdf />} disabled={busy}
            onClick={() => run(() => documentAPI.downloadPDF(doc.id), 'Could not create the PDF')}>PDF</Button>
          <Button startIcon={<Email />} onClick={() => setEmailing(true)}>Email</Button>
          {doc.file_name && (
            <Button startIcon={<AttachFile />}
              onClick={() => run(() => documentAPI.downloadFile(doc.id, doc.file_name), 'Download failed')}>
              {doc.file_name}
            </Button>
          )}
        </Box>
        <Box display="flex" gap={1}>
          {!locked && <Button startIcon={<Edit />} onClick={() => onEdit(doc)}>Edit</Button>}
          <Button variant="contained" onClick={onClose}>Close</Button>
        </Box>
      </DialogActions>

      {emailing && (
        <EmailDialog
          doc={doc}
          typeDef={typeDef}
          clientEmail={client?.email}
          companyName={companyName}
          onClose={() => setEmailing(false)}
          onSent={(message) => { setEmailing(false); setNotice(message); }}
        />
      )}
    </Dialog>
  );
}
