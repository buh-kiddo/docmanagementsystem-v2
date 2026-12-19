import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge, Box, Button, Divider, IconButton, List, ListItemButton, ListItemText, Popover, Tooltip, Typography
} from '@mui/material';
import { Notifications } from '@mui/icons-material';
import { notificationAPI } from '../../utils/api';
import { formatDateTime } from '../../utils/format';

const POLL_INTERVAL_MS = 60 * 1000;

/** Bell with the unread count; checks for new notifications every minute. */
export default function NotificationBell({ onOpen }) {
  const [anchor, setAnchor] = useState(null);
  const [data, setData] = useState({ unread: 0, items: [] });

  const load = useCallback(() => {
    notificationAPI.getAll().then(setData).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const open = async (item) => {
    setAnchor(null);
    if (!item.read) await notificationAPI.markRead(item.id).catch(() => {});
    load();
    onOpen(item);
  };

  const markAll = async () => {
    await notificationAPI.markAllRead().catch(() => {});
    load();
  };

  return (
    <>
      <Tooltip title="Notifications">
        <IconButton onClick={(e) => { setAnchor(e.currentTarget); load(); }} aria-label="Notifications">
          <Badge badgeContent={data.unread} color="error" max={99}><Notifications /></Badge>
        </IconButton>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { width: 360, maxWidth: '95vw', maxHeight: 480 } }}
      >
        <Box display="flex" justifyContent="space-between" alignItems="center" px={2} py={1}>
          <Typography fontWeight={600}>Notifications</Typography>
          <Button size="small" disabled={data.unread === 0} onClick={markAll}>Mark all read</Button>
        </Box>
        <Divider />
        <List dense disablePadding>
          {data.items.map((item) => (
            <ListItemButton key={item.id} onClick={() => open(item)} sx={{ bgcolor: item.read ? undefined : 'action.hover' }}>
              <ListItemText
                primary={item.message}
                secondary={formatDateTime(item.createdAt)}
                primaryTypographyProps={{ fontWeight: item.read ? 400 : 600, variant: 'body2' }}
              />
            </ListItemButton>
          ))}
          {data.items.length === 0 && (
            <Typography color="text.secondary" sx={{ p: 2 }}>You're all caught up.</Typography>
          )}
        </List>
      </Popover>
    </>
  );
}
