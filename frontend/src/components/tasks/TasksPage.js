import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, Checkbox, Chip, IconButton, Link, List, ListItem, ListItemIcon, ListItemText,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography
} from '@mui/material';
import { Add, Delete, Edit } from '@mui/icons-material';
import { documentAPI, errorMessage, taskAPI, userAPI } from '../../utils/api';
import { formatDate } from '../../utils/format';
import TaskDialog, { TASK_PRIORITIES, TASK_STATUSES } from './TaskDialog';

const isOverdue = (task) => task.status !== 'done' && task.dueDate && task.dueDate < new Date().toISOString().slice(0, 10);

export default function TasksPage({ user, onOpenDocument }) {
  const [tasks, setTasks] = useState([]);
  const [scope, setScope] = useState('mine');
  const [status, setStatus] = useState('active');
  const [colleagues, setColleagues] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [dialog, setDialog] = useState({ open: false, task: null });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const all = await taskAPI.getAll(scope === 'mine' ? { scope: 'mine' } : {});
      setTasks(status === 'active' ? all.filter((t) => t.status !== 'done') : all);
    } catch (err) {
      setError(errorMessage(err, 'Could not load tasks'));
    }
  }, [scope, status]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    Promise.all([userAPI.getAll(), documentAPI.getAll()])
      .then(([people, docs]) => {
        setColleagues(people.filter((p) => p.status === 'active'));
        setDocuments(docs);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load people and documents')));
  }, []);

  const update = async (task, changes) => {
    try {
      await taskAPI.update(task.id, changes);
      load();
    } catch (err) {
      setError(errorMessage(err, 'Could not update the task'));
    }
  };

  const remove = async (task) => {
    if (!window.confirm(`Delete the task "${task.title}"?`)) return;
    try {
      await taskAPI.delete(task.id);
      load();
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the task'));
    }
  };

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2} gap={2} flexWrap="wrap">
        <Box>
          <Typography variant="h4">Tasks</Typography>
          <Typography color="text.secondary">Follow-ups for your team, optionally linked to a document</Typography>
        </Box>
        <Button variant="contained" startIcon={<Add />} onClick={() => setDialog({ open: true, task: null })}>New task</Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Box display="flex" gap={2} mb={2} flexWrap="wrap">
        <ToggleButtonGroup size="small" exclusive value={scope} onChange={(_e, v) => v && setScope(v)}>
          <ToggleButton value="mine">Mine</ToggleButton>
          <ToggleButton value="all">Everyone</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup size="small" exclusive value={status} onChange={(_e, v) => v && setStatus(v)}>
          <ToggleButton value="active">Open</ToggleButton>
          <ToggleButton value="all">Including done</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Card>
        <List disablePadding>
          {tasks.map((task) => (
            <ListItem
              key={task.id}
              divider
              secondaryAction={(
                <>
                  <Tooltip title="Edit"><IconButton onClick={() => setDialog({ open: true, task })}><Edit fontSize="small" /></IconButton></Tooltip>
                  {(task.createdBy === user.id || user.role === 'manager') && (
                    <Tooltip title="Delete"><IconButton onClick={() => remove(task)}><Delete fontSize="small" /></IconButton></Tooltip>
                  )}
                </>
              )}
            >
              <ListItemIcon>
                <Checkbox edge="start" checked={task.status === 'done'}
                  onChange={() => update(task, { status: task.status === 'done' ? 'open' : 'done' })} />
              </ListItemIcon>
              <ListItemText
                primary={(
                  <Box display="flex" gap={1} alignItems="center" flexWrap="wrap" pr={10}>
                    <Typography sx={task.status === 'done' ? { textDecoration: 'line-through', color: 'text.secondary' } : {}}>
                      {task.title}
                    </Typography>
                    {task.priority !== 'normal' && (
                      <Chip size="small" label={TASK_PRIORITIES[task.priority]} color={task.priority === 'high' ? 'error' : 'default'} variant="outlined" />
                    )}
                    {task.status === 'in_progress' && <Chip size="small" label={TASK_STATUSES.in_progress} color="info" />}
                    {isOverdue(task) && <Chip size="small" label="Overdue" color="error" />}
                  </Box>
                )}
                secondary={(
                  <>
                    {[task.assignedToName && `For ${task.assignedToName}`, task.dueDate && `due ${formatDate(task.dueDate)}`, `by ${task.createdByName}`]
                      .filter(Boolean).join(' · ')}
                    {task.documentId && (
                      <>
                        {' · '}
                        <Link component="button" variant="body2" onClick={() => onOpenDocument(task.documentId)}>
                          {task.documentNumber}
                        </Link>
                      </>
                    )}
                  </>
                )}
              />
            </ListItem>
          ))}
          {tasks.length === 0 && (
            <ListItem><ListItemText secondary="No tasks here." /></ListItem>
          )}
        </List>
      </Card>

      <TaskDialog
        open={dialog.open}
        task={dialog.task}
        colleagues={colleagues}
        documents={documents}
        onClose={() => setDialog({ open: false, task: null })}
        onSaved={() => { setDialog({ open: false, task: null }); load(); }}
      />
    </Box>
  );
}
