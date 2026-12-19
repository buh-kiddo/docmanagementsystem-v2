import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Checkbox, IconButton, List, ListItem, ListItemIcon, ListItemText, MenuItem, TextField
} from '@mui/material';
import { Add } from '@mui/icons-material';
import { errorMessage, taskAPI } from '../../utils/api';
import { formatDate } from '../../utils/format';

/** Follow-up tasks for one document, with a quick way to add one. */
export default function DocumentTasks({ doc, colleagues, onError }) {
  const [tasks, setTasks] = useState([]);
  const [draft, setDraft] = useState({ title: '', assignedTo: '', dueDate: '' });

  const load = useCallback(() => {
    taskAPI.getAll({ documentId: doc.id }).then(setTasks).catch((err) => onError(errorMessage(err, 'Could not load tasks')));
  }, [doc.id, onError]);

  useEffect(load, [load]);

  const add = async () => {
    try {
      await taskAPI.create({ ...draft, documentId: doc.id });
      setDraft({ title: '', assignedTo: '', dueDate: '' });
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not add the task'));
    }
  };

  const toggle = async (task) => {
    try {
      await taskAPI.update(task.id, { status: task.status === 'done' ? 'open' : 'done' });
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not update the task'));
    }
  };

  return (
    <Box>
      <List dense disablePadding>
        {tasks.map((task) => (
          <ListItem key={task.id} disableGutters>
            <ListItemIcon sx={{ minWidth: 36 }}>
              <Checkbox edge="start" checked={task.status === 'done'} onChange={() => toggle(task)} />
            </ListItemIcon>
            <ListItemText
              primary={task.title}
              primaryTypographyProps={{ sx: task.status === 'done' ? { textDecoration: 'line-through', color: 'text.secondary' } : {} }}
              secondary={[task.assignedToName, task.dueDate && `due ${formatDate(task.dueDate)}`].filter(Boolean).join(' · ')}
            />
          </ListItem>
        ))}
      </List>
      <Box display="flex" gap={1} mt={1} flexWrap="wrap">
        <TextField size="small" label="New task" sx={{ flex: 2, minWidth: 180 }} value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <TextField select size="small" label="For" sx={{ flex: 1, minWidth: 120 }} value={draft.assignedTo}
          onChange={(e) => setDraft({ ...draft, assignedTo: e.target.value })}>
          <MenuItem value="">Nobody</MenuItem>
          {colleagues.map((c) => <MenuItem key={c.id} value={c.id}>{c.username}</MenuItem>)}
        </TextField>
        <TextField type="date" size="small" label="Due" InputLabelProps={{ shrink: true }} value={draft.dueDate}
          onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
        <IconButton color="primary" onClick={add} disabled={!draft.title.trim()} aria-label="Add task"><Add /></IconButton>
      </Box>
    </Box>
  );
}
