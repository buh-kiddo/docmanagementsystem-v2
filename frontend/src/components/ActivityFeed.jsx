import { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  List,
  ListItem,
  ListItemText,
  ListItemAvatar,
  Avatar,
  Chip,
  Button,
  Badge,
  Alert
} from '@mui/material';
import {
  Description,
  Comment,
  Update
} from '@mui/icons-material';
import { documentAPI, errorMessage } from '../utils/api';

const ActivityFeed = ({ user }) => {
  const [loadError, setLoadError] = useState('');
  const [activities, setActivities] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const fetchActivities = useCallback(async () => {
    try {
      const documents = await documentAPI.getAll();

      // Generate activity feed from documents
      const activityList = [];

      documents.forEach(doc => {
        // Document creation
        activityList.push({
          id: `create-${doc.id}`,
          type: 'create',
          user: doc.createdBy,
          document: doc.title,
          timestamp: doc.createdAt,
          icon: <Description />
        });

        // Comments
        doc.comments?.forEach(comment => {
          activityList.push({
            id: `comment-${comment.id}`,
            type: 'comment',
            user: comment.username,
            document: doc.title,
            timestamp: comment.createdAt,
            icon: <Comment />
          });
        });

        // Version updates
        if (doc.version > 1) {
          activityList.push({
            id: `version-${doc.id}`,
            type: 'version',
            user: doc.updatedBy || doc.createdBy,
            document: doc.title,
            timestamp: doc.updatedAt || doc.createdAt,
            icon: <Update />
          });
        }
      });

      // Sort by timestamp
      activityList.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      setActivities(activityList.slice(0, 20));

    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load activity'));
    }
  }, []);

  const generateNotifications = useCallback(async () => {
    try {
      const documents = await documentAPI.getAll();
      const notifs = [];

      // Due date notifications
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      documents.forEach(doc => {
        if (doc.dueDate) {
          const dueDate = new Date(doc.dueDate);
          if (dueDate <= tomorrow && dueDate >= today) {
            notifs.push({
              id: `due-${doc.id}`,
              type: 'due',
              message: `"${doc.title}" is due soon`,
              timestamp: doc.dueDate,
              priority: 'high'
            });
          }
        }

        // Assignment notifications
        if (doc.assignedTo === user.id) {
          notifs.push({
            id: `assigned-${doc.id}`,
            type: 'assigned',
            message: `You were assigned "${doc.title}"`,
            timestamp: doc.createdAt,
            priority: 'medium'
          });
        }
      });

      setNotifications(notifs);
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load notifications'));
    }
  }, [user.id]);

  useEffect(() => {
    fetchActivities();
    generateNotifications();
  }, [fetchActivities, generateNotifications]);

  const getActivityMessage = (activity) => {
    switch (activity.type) {
      case 'create':
        return `created document "${activity.document}"`;
      case 'comment':
        return `commented on "${activity.document}"`;
      case 'version':
        return `updated version of "${activity.document}"`;
      case 'favorite':
        return `favorited "${activity.document}"`;
      case 'share':
        return `shared "${activity.document}"`;
      default:
        return `interacted with "${activity.document}"`;
    }
  };

  const getActivityColor = (type) => {
    switch (type) {
      case 'create': return 'primary';
      case 'comment': return 'info';
      case 'version': return 'warning';
      case 'favorite': return 'error';
      case 'share': return 'success';
      default: return 'default';
    }
  };

  return (
    <Box>
      {loadError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLoadError('')}>{loadError}</Alert>}
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 3 }}>
        Activity Feed
      </Typography>

      {/* Notifications */}
      {notifications.length > 0 && (
        <Card sx={{ mb: 3, bgcolor: 'warning.light' }}>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              <Badge badgeContent={notifications.length} color="error">
                Notifications
              </Badge>
            </Typography>
            {notifications.map(notif => (
              <Box key={notif.id} sx={{ mb: 1, p: 1, bgcolor: 'white', borderRadius: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {notif.message}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {new Date(notif.timestamp).toLocaleString()}
                </Typography>
              </Box>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Activity Feed */}
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Recent Activity
          </Typography>

          <List>
            {activities.map((activity) => (
              <ListItem key={activity.id} divider>
                <ListItemAvatar>
                  <Avatar sx={{ bgcolor: `${getActivityColor(activity.type)}.main` }}>
                    {activity.icon}
                  </Avatar>
                </ListItemAvatar>
                <ListItemText
                  primary={
                    <Box display="flex" alignItems="center" gap={1}>
                      <Typography variant="body2">
                        <strong>{activity.user}</strong> {getActivityMessage(activity)}
                      </Typography>
                      <Chip
                        label={activity.type}
                        size="small"
                        color={getActivityColor(activity.type)}
                      />
                    </Box>
                  }
                  secondary={new Date(activity.timestamp).toLocaleString()}
                />
              </ListItem>
            ))}
          </List>

          {activities.length === 0 && (
            <Typography variant="body2" color="text.secondary" textAlign="center" py={3}>
              No recent activity
            </Typography>
          )}

          <Box textAlign="center" mt={2}>
            <Button variant="outlined" onClick={fetchActivities}>
              Refresh Activity
            </Button>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
};

export default ActivityFeed;