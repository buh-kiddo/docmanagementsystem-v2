import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Chip,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  TextField,
  DialogActions,
  Alert
} from '@mui/material';
import { documentAPI, errorMessage } from '../utils/api';

const DocumentCalendar = ({ user }) => {
  const [loadError, setLoadError] = useState('');
  const [documents, setDocuments] = useState([]);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDateDialog, setDueDateDialog] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [dueDate, setDueDate] = useState('');

  useEffect(() => {
    fetchDocuments();
  }, []);

  const fetchDocuments = async () => {
    try {
      const data = await documentAPI.getAll();
      setDocuments(data);
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load documents'));
    }
  };

  const getDocumentsForDate = (date) => {
    return documents.filter(doc =>
      doc.dueDate && doc.dueDate.split('T')[0] === date
    );
  };

  const getUpcomingDueDates = () => {
    const today = new Date();
    const upcoming = documents
      .filter(doc => doc.dueDate && new Date(doc.dueDate) >= today)
      .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
      .slice(0, 5);
    return upcoming;
  };

  const getOverdueDocs = () => {
    const today = new Date();
    return documents.filter(doc =>
      doc.dueDate && new Date(doc.dueDate) < today && doc.workflow !== 'approved'
    );
  };

  const handleSetDueDate = async () => {
    if (!selectedDoc || !dueDate) return;

    try {
      await documentAPI.updateWorkflow(selectedDoc.id, selectedDoc.workflow, selectedDoc.assignedTo, dueDate);
      setDueDateDialog(false);
      setSelectedDoc(null);
      setDueDate('');
      fetchDocuments();
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not set the due date'));
    }
  };

  const upcomingDocs = getUpcomingDueDates();
  const overdueDocs = getOverdueDocs();
  const todayDocs = getDocumentsForDate(selectedDate);

  return (
    <Box>
      {loadError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLoadError('')}>{loadError}</Alert>}
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 3 }}>
        Document Calendar
      </Typography>

      <Grid container spacing={3}>
        {/* Calendar Overview */}
        <Grid item xs={12} md={8}>
          <Card>
            <CardContent>
              <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
                <Typography variant="h6">Due Dates Overview</Typography>
                <TextField
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  size="small"
                />
              </Box>

              {/* Today's Documents */}
              <Typography variant="subtitle1" gutterBottom>
                Documents due on {new Date(selectedDate).toLocaleDateString()}:
              </Typography>
              {todayDocs.length > 0 ? (
                <Grid container spacing={2}>
                  {todayDocs.map(doc => (
                    <Grid item xs={12} sm={6} key={doc.id}>
                      <Card variant="outlined">
                        <CardContent sx={{ p: 2 }}>
                          <Typography variant="body1" sx={{ fontWeight: 600 }}>
                            {doc.title}
                          </Typography>
                          <Chip
                            label={doc.type}
                            size="small"
                            color="primary"
                            sx={{ mt: 1 }}
                          />
                        </CardContent>
                      </Card>
                    </Grid>
                  ))}
                </Grid>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No documents due on this date
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Sidebar */}
        <Grid item xs={12} md={4}>
          {/* Overdue Documents */}
          {overdueDocs.length > 0 && (
            <Card sx={{ mb: 3 }}>
              <CardContent>
                <Typography variant="h6" color="error" gutterBottom>
                  Overdue ({overdueDocs.length})
                </Typography>
                {overdueDocs.map(doc => (
                  <Box key={doc.id} sx={{ mb: 2, p: 2, bgcolor: 'error.light', borderRadius: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {doc.title}
                    </Typography>
                    <Typography variant="caption" color="error">
                      Due: {new Date(doc.dueDate).toLocaleDateString()}
                    </Typography>
                  </Box>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Upcoming Due Dates */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Upcoming Due Dates
              </Typography>
              {upcomingDocs.length > 0 ? (
                upcomingDocs.map(doc => (
                  <Box key={doc.id} sx={{ mb: 2, p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {doc.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Due: {new Date(doc.dueDate).toLocaleDateString()}
                    </Typography>
                    <Box mt={1}>
                      <Chip label={doc.type} size="small" />
                    </Box>
                  </Box>
                ))
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No upcoming due dates
                </Typography>
              )}
            </CardContent>
          </Card>

          {/* Quick Actions */}
          <Card sx={{ mt: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Quick Actions
              </Typography>
              <Button
                fullWidth
                variant="outlined"
                onClick={() => {
                  const docsWithoutDueDate = documents.filter(doc => !doc.dueDate);
                  if (docsWithoutDueDate.length > 0) {
                    setSelectedDoc(docsWithoutDueDate[0]);
                    setDueDateDialog(true);
                  }
                }}
                sx={{ mb: 1 }}
              >
                Set Due Dates
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Due Date Dialog */}
      <Dialog open={dueDateDialog} onClose={() => setDueDateDialog(false)}>
        <DialogTitle>Set Due Date</DialogTitle>
        <DialogContent>
          <Typography variant="body2" gutterBottom>
            Document: {selectedDoc?.title}
          </Typography>
          <TextField
            fullWidth
            type="datetime-local"
            label="Due Date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            sx={{ mt: 2 }}
            InputLabelProps={{ shrink: true }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDueDateDialog(false)}>Cancel</Button>
          <Button onClick={handleSetDueDate} variant="contained">Set Due Date</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DocumentCalendar;