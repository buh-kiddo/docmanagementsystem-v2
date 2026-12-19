import { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Button,
  Avatar,
  Chip,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Alert
} from '@mui/material';
import {
  Description,
  TrendingUp,
  Schedule,
  Person,
  Business
} from '@mui/icons-material';
import { documentAPI, companyAPI, errorMessage } from '../utils/api';

const UserDashboard = ({ user }) => {
  const [loadError, setLoadError] = useState('');
  const [stats, setStats] = useState({
    totalDocuments: 0,
    recentDocuments: [],
    documentsByType: {},
    weeklyActivity: 0
  });
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = useCallback(async () => {
    try {
      const [documents, userCompany] = await Promise.all([
        documentAPI.getAll().catch(() => []),
        user.role === 'admin' ? null : companyAPI.getMine().catch(() => null)
      ]);

      setCompany(userCompany);

      // Calculate stats
      const now = new Date();
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const recentDocs = documents
        .filter(doc => new Date(doc.createdAt) >= weekAgo)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5);

      const docsByType = {};
      documents.forEach(doc => {
        docsByType[doc.type] = (docsByType[doc.type] || 0) + 1;
      });

      setStats({
        totalDocuments: documents.length,
        recentDocuments: recentDocs,
        documentsByType: docsByType,
        weeklyActivity: recentDocs.length
      });
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load your dashboard'));
    } finally {
      setLoading(false);
    }
  }, [user.role]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const getInitials = (name) => {
    return name ? name.split(' ').map(n => n[0]).join('').toUpperCase() : 'U';
  };

  const getTypeColor = (type) => {
    const colors = {
      'Quotation': 'primary',
      'L.P.O': 'secondary',
      'Invoice': 'success',
      'Receipt': 'warning',
      'Delivery Note': 'info'
    };
    return colors[type] || 'default';
  };

  if (loading) {
    return <LinearProgress />;
  }

  return (
    <Box>
      {loadError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLoadError('')}>{loadError}</Alert>}
      {/* Welcome Section */}
      <Card sx={{ mb: 4, background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: 'white' }}>
        <CardContent sx={{ p: 4 }}>
          <Grid container spacing={3} alignItems="center">
            <Grid item>
              <Avatar
                sx={{
                  width: 80,
                  height: 80,
                  bgcolor: 'rgba(255,255,255,0.2)',
                  fontSize: '2rem',
                  fontWeight: 700
                }}
              >
                {getInitials(user.username)}
              </Avatar>
            </Grid>
            <Grid item xs>
              <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
                Welcome back, {user.username}!
              </Typography>
              <Typography variant="h6" sx={{ opacity: 0.9, mb: 2 }}>
                {user.role.charAt(0).toUpperCase() + user.role.slice(1)} Dashboard
              </Typography>
              {company && (
                <Chip
                  icon={<Business />}
                  label={company.name}
                  sx={{
                    bgcolor: 'rgba(255,255,255,0.2)',
                    color: 'white',
                    '& .MuiChip-icon': { color: 'white' }
                  }}
                />
              )}
            </Grid>
            <Grid item>
              <Box textAlign="center">
                <Typography variant="h3" sx={{ fontWeight: 700 }}>
                  {stats.totalDocuments}
                </Typography>
                <Typography variant="body1" sx={{ opacity: 0.9 }}>
                  Total Documents
                </Typography>
              </Box>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Grid container spacing={3}>
        {/* Quick Stats */}
        <Grid item xs={12} md={8}>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={6} sm={3}>
              <Card sx={{ textAlign: 'center', p: 2 }}>
                <TrendingUp color="primary" sx={{ fontSize: 40, mb: 1 }} />
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {stats.weeklyActivity}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  This Week
                </Typography>
              </Card>
            </Grid>
            <Grid item xs={6} sm={3}>
              <Card sx={{ textAlign: 'center', p: 2 }}>
                <Description color="success" sx={{ fontSize: 40, mb: 1 }} />
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {Object.keys(stats.documentsByType).length}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Doc Types
                </Typography>
              </Card>
            </Grid>
            <Grid item xs={6} sm={3}>
              <Card sx={{ textAlign: 'center', p: 2 }}>
                <Schedule color="warning" sx={{ fontSize: 40, mb: 1 }} />
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {stats.recentDocuments.length}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Recent
                </Typography>
              </Card>
            </Grid>
            <Grid item xs={6} sm={3}>
              <Card sx={{ textAlign: 'center', p: 2 }}>
                <Person color="info" sx={{ fontSize: 40, mb: 1 }} />
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {user.role === 'manager' ? 'Manager' : 'User'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Role
                </Typography>
              </Card>
            </Grid>
          </Grid>

          {/* Document Types Breakdown */}
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 3 }}>
                Document Types Overview
              </Typography>
              <Grid container spacing={2}>
                {Object.entries(stats.documentsByType).map(([type, count]) => (
                  <Grid item xs={12} sm={6} key={type}>
                    <Box display="flex" alignItems="center" justifyContent="space-between" mb={1}>
                      <Box display="flex" alignItems="center" gap={1}>
                        <Chip
                          label={type}
                          color={getTypeColor(type)}
                          size="small"
                        />
                      </Box>
                      <Typography variant="h6" sx={{ fontWeight: 600 }}>
                        {count}
                      </Typography>
                    </Box>
                    <LinearProgress
                      variant="determinate"
                      value={(count / stats.totalDocuments) * 100}
                      color={getTypeColor(type)}
                      sx={{ height: 6, borderRadius: 3 }}
                    />
                  </Grid>
                ))}
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        {/* Recent Activity */}
        <Grid item xs={12} md={4}>
          <Card sx={{ height: 'fit-content' }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                Recent Documents
              </Typography>
              {stats.recentDocuments.length > 0 ? (
                <List dense>
                  {stats.recentDocuments.map((doc) => (
                    <ListItem key={doc.id} sx={{ px: 0 }}>
                      <ListItemIcon>
                        <Description color="primary" />
                      </ListItemIcon>
                      <ListItemText
                        primary={doc.title}
                        secondary={
                          <Box display="flex" alignItems="center" gap={1} mt={0.5}>
                            <Chip
                              label={doc.type}
                              color={getTypeColor(doc.type)}
                              size="small"
                            />
                            <Typography variant="caption" color="text.secondary">
                              {new Date(doc.createdAt).toLocaleDateString()}
                            </Typography>
                          </Box>
                        }
                      />
                    </ListItem>
                  ))}
                </List>
              ) : (
                <Typography variant="body2" color="text.secondary" textAlign="center" py={3}>
                  No recent documents
                </Typography>
              )}

              <Button
                variant="outlined"
                fullWidth
                sx={{ mt: 2 }}
                href="#documents"
              >
                View All Documents
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default UserDashboard;