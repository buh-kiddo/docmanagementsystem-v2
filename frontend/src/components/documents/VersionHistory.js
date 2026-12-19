import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, List, ListItem, ListItemText,
  Table, TableBody, TableCell, TableHead, TableRow, Typography
} from '@mui/material';
import { documentAPI, errorMessage } from '../../utils/api';
import { formatDateTime, formatMoney } from '../../utils/format';

function ComparisonDialog({ doc, version, onClose }) {
  const [diff, setDiff] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    documentAPI.compareVersion(doc.id, version)
      .then(setDiff)
      .catch((err) => setError(errorMessage(err, 'Could not compare the versions')));
  }, [doc.id, version]);

  const money = (value) => formatMoney(value, doc.currency);
  const nothingChanged = diff && diff.fields.length === 0
    && !diff.items.added.length && !diff.items.removed.length && !diff.items.changed.length;

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Revision {version} compared with the current document</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {nothingChanged && <Typography color="text.secondary">No differences.</Typography>}

        {diff?.fields.length > 0 && (
          <Table size="small">
            <TableHead>
              <TableRow><TableCell>Field</TableCell><TableCell>Revision {version}</TableCell><TableCell>Now</TableCell></TableRow>
            </TableHead>
            <TableBody>
              {diff.fields.map((change) => (
                <TableRow key={change.label}>
                  <TableCell>{change.label}</TableCell>
                  <TableCell sx={{ color: 'error.main', whiteSpace: 'pre-line' }}>{String(change.before) || '—'}</TableCell>
                  <TableCell sx={{ color: 'success.main', whiteSpace: 'pre-line' }}>{String(change.after) || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {diff && (diff.items.added.length > 0 || diff.items.removed.length > 0 || diff.items.changed.length > 0) && (
          <Box mt={3}>
            <Typography variant="subtitle1" fontWeight={600}>Items</Typography>
            {diff.items.added.map((item) => (
              <Typography key={`+${item.description}`} color="success.main">
                + {item.description} ({item.quantity} × {money(item.unit_price)})
              </Typography>
            ))}
            {diff.items.removed.map((item) => (
              <Typography key={`-${item.description}`} color="error.main" sx={{ textDecoration: 'line-through' }}>
                {item.description} ({item.quantity} × {money(item.unit_price)})
              </Typography>
            ))}
            {diff.items.changed.map((item) => (
              <Typography key={`~${item.description}`}>
                {item.description}: {item.before.quantity} × {money(item.before.unit_price)} → {item.after.quantity} × {money(item.after.unit_price)}
              </Typography>
            ))}
          </Box>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}

/** Earlier revisions of a document, each comparable with the current one. */
export default function VersionHistory({ doc }) {
  const [versions, setVersions] = useState([]);
  const [comparing, setComparing] = useState(null);

  useEffect(() => {
    documentAPI.getVersions(doc.id).then(setVersions).catch(() => setVersions([]));
  }, [doc.id, doc.version]);

  if (versions.length === 0) return <Typography color="text.secondary">No earlier revisions.</Typography>;

  return (
    <>
      <List dense disablePadding>
        {versions.map((v) => (
          <ListItem
            key={v.id}
            disableGutters
            secondaryAction={<Button size="small" onClick={() => setComparing(v.version)}>Compare</Button>}
          >
            <ListItemText
              primary={`Revision ${v.version}: ${v.title}`}
              secondary={`${v.changed_by_name || ''} · ${formatDateTime(v.createdAt)}`}
            />
          </ListItem>
        ))}
      </List>
      {comparing && <ComparisonDialog doc={doc} version={comparing} onClose={() => setComparing(null)} />}
    </>
  );
}
