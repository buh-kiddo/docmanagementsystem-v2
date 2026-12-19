import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, IconButton, InputAdornment, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Tooltip, Typography
} from '@mui/material';
import { Add, Delete, Edit, Search } from '@mui/icons-material';
import { clientAPI, errorMessage } from '../../utils/api';
import ClientDialog from './ClientDialog';

const SEARCH_DELAY_MS = 300;

export default function ClientsPage({ user }) {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState({ open: false, client: null });

  const loadClients = useCallback(async (term) => {
    try {
      setClients(await clientAPI.getAll(term));
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Could not load clients'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => loadClients(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, loadClients]);

  const handleSaved = () => {
    setDialog({ open: false, client: null });
    loadClients(search.trim());
  };

  const handleDelete = async (client) => {
    if (!window.confirm(`Delete ${client.name}?`)) return;
    try {
      await clientAPI.delete(client.id);
      loadClients(search.trim());
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the client'));
    }
  };

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3} gap={2} flexWrap="wrap">
        <Box>
          <Typography variant="h4">Clients</Typography>
          <Typography color="text.secondary">People and businesses you send documents to</Typography>
        </Box>
        <Button variant="contained" startIcon={<Add />} onClick={() => setDialog({ open: true, client: null })}>
          New client
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Card sx={{ p: 2, mb: 2 }}>
        <TextField
          fullWidth
          placeholder="Search by name, email or phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search /></InputAdornment> }}
        />
      </Card>

      <TableContainer component={Card}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Phone</TableCell>
              <TableCell>Email</TableCell>
              <TableCell>KRA PIN</TableCell>
              <TableCell align="right">Documents</TableCell>
              <TableCell align="right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {clients.map((client) => (
              <TableRow key={client.id} hover>
                <TableCell>
                  <Typography fontWeight={500}>{client.name}</Typography>
                  {client.address && <Typography variant="caption" color="text.secondary">{client.address}</Typography>}
                </TableCell>
                <TableCell>{client.phone}</TableCell>
                <TableCell>{client.email}</TableCell>
                <TableCell>{client.tax_pin}</TableCell>
                <TableCell align="right">{client.document_count}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <Tooltip title="Edit">
                    <IconButton onClick={() => setDialog({ open: true, client })}><Edit fontSize="small" /></IconButton>
                  </Tooltip>
                  {user.role === 'manager' && (
                    <Tooltip title={client.document_count > 0 ? 'Used on documents' : 'Delete'}>
                      <span>
                        <IconButton color="error" disabled={client.document_count > 0} onClick={() => handleDelete(client)}>
                          <Delete fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!loading && clients.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                  {search ? 'No clients match your search' : 'No clients yet'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <ClientDialog
        open={dialog.open}
        client={dialog.client}
        onClose={() => setDialog({ open: false, client: null })}
        onSaved={handleSaved}
      />
    </Box>
  );
}
