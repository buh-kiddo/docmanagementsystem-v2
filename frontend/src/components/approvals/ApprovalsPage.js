import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Grid, IconButton, List, ListItem, ListItemText,
  Tab, Tabs, Typography
} from '@mui/material';
import { Add, Delete, Edit } from '@mui/icons-material';
import { approvalAPI, errorMessage, userAPI } from '../../utils/api';
import { formatDate, formatMoney } from '../../utils/format';
import WorkflowDialog from './WorkflowDialog';

export default function ApprovalsPage({ user, onOpenDocument }) {
  const isManager = user.role === 'manager';
  const [tab, setTab] = useState('waiting');
  const [pending, setPending] = useState([]);
  const [workflows, setWorkflows] = useState([]);
  const [colleagues, setColleagues] = useState([]);
  const [dialog, setDialog] = useState({ open: false, workflow: null });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [waiting, flows, people] = await Promise.all([approvalAPI.getPending(), approvalAPI.getWorkflows(), userAPI.getAll()]);
      setPending(waiting);
      setWorkflows(flows);
      setColleagues(people.filter((p) => p.status === 'active'));
    } catch (err) {
      setError(errorMessage(err, 'Could not load approvals'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const remove = async (workflow) => {
    if (!window.confirm(`Delete the workflow "${workflow.name}"? Documents already being approved are not affected.`)) return;
    try {
      await approvalAPI.deleteWorkflow(workflow.id);
      load();
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the workflow'));
    }
  };

  return (
    <Box>
      <Typography variant="h4">Approvals</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>Documents waiting for you, and who approves what</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Tabs value={tab} onChange={(_e, value) => setTab(value)} sx={{ mb: 3 }}>
        <Tab value="waiting" label={`Waiting for me (${pending.length})`} />
        <Tab value="workflows" label="Workflows" />
      </Tabs>

      {tab === 'waiting' && (
        <Grid container spacing={2}>
          {pending.map((doc) => {
            const step = doc.approval.find((s) => s.status === 'pending');
            return (
              <Grid item xs={12} sm={6} lg={4} key={doc.id}>
                <Card>
                  <CardActionArea onClick={() => onOpenDocument(doc.id)}>
                    <CardContent>
                      <Typography variant="caption" color="text.secondary">{doc.document_number} · {formatDate(doc.createdAt)}</Typography>
                      <Typography variant="subtitle1" fontWeight={600}>{doc.title}</Typography>
                      <Typography variant="body2" color="text.secondary">{doc.client_name || 'Walk-in customer'} · by {doc.createdBy}</Typography>
                      <Box display="flex" justifyContent="space-between" alignItems="center" mt={1}>
                        <Typography fontWeight={600}>{formatMoney(doc.total_amount, doc.currency)}</Typography>
                        <Chip size="small" color="warning" label={step?.name} />
                      </Box>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            );
          })}
          {pending.length === 0 && (
            <Grid item xs={12}><Typography color="text.secondary">Nothing is waiting for your approval.</Typography></Grid>
          )}
        </Grid>
      )}

      {tab === 'workflows' && (
        <Card>
          <CardContent>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              Without a workflow, any manager can approve a document in one step. When several workflows match,
              the one with the highest amount that the document reaches is used.
            </Typography>
            {isManager && (
              <Button startIcon={<Add />} onClick={() => setDialog({ open: true, workflow: null })}>New workflow</Button>
            )}
            <List>
              {workflows.map((w) => (
                <ListItem
                  key={w.id}
                  divider
                  secondaryAction={isManager && (
                    <>
                      <IconButton aria-label="Edit" onClick={() => setDialog({ open: true, workflow: w })}><Edit fontSize="small" /></IconButton>
                      <IconButton aria-label="Delete" onClick={() => remove(w)}><Delete fontSize="small" /></IconButton>
                    </>
                  )}
                >
                  <ListItemText
                    primary={(
                      <Box display="flex" gap={1} alignItems="center">
                        {w.name}
                        {!w.active && <Chip size="small" label="off" />}
                      </Box>
                    )}
                    secondary={`${w.documentType}${w.minAmount > 0 ? ` from ${w.minAmount.toLocaleString('en-KE')}` : ''}: ${
                      w.steps.map((s) => `${s.name} (${s.approverName || 'any manager'})`).join(' → ')}`}
                  />
                </ListItem>
              ))}
              {workflows.length === 0 && <ListItem><ListItemText secondary="No workflows yet." /></ListItem>}
            </List>
          </CardContent>
        </Card>
      )}

      <WorkflowDialog
        open={dialog.open}
        workflow={dialog.workflow}
        colleagues={colleagues}
        onClose={() => setDialog({ open: false, workflow: null })}
        onSaved={() => { setDialog({ open: false, workflow: null }); load(); }}
      />
    </Box>
  );
}
