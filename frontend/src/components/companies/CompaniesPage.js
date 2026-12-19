import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Avatar, Box, Button, Card, IconButton, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Tooltip, Typography
} from '@mui/material';
import { Add, Business, Delete, Edit } from '@mui/icons-material';
import { companyAPI, errorMessage } from '../../utils/api';
import { formatDate } from '../../utils/format';
import CompanyDialog from './CompanyDialog';

export default function CompaniesPage() {
  const [companies, setCompanies] = useState([]);
  const [currencies, setCurrencies] = useState(['KES']);
  const [dialog, setDialog] = useState({ open: false, company: null });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setCompanies(await companyAPI.getAll());
    } catch (err) {
      setError(errorMessage(err, 'Could not load companies'));
    }
  }, []);

  useEffect(() => {
    load();
    companyAPI.getCurrencies().then(setCurrencies).catch(() => {});
  }, [load]);

  const handleDelete = async (company) => {
    if (!window.confirm(`Delete ${company.name}?`)) return;
    try {
      await companyAPI.delete(company.id);
      load();
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the company'));
    }
  };

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4">Companies</Typography>
        <Button variant="contained" startIcon={<Add />} onClick={() => setDialog({ open: true, company: null })}>
          New company
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <TableContainer component={Card}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Company</TableCell>
              <TableCell>Contact</TableCell>
              <TableCell>KRA PIN</TableCell>
              <TableCell>Currency</TableCell>
              <TableCell>Created</TableCell>
              <TableCell align="right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {companies.map((company) => (
              <TableRow key={company.id} hover>
                <TableCell>
                  <Box display="flex" alignItems="center" gap={1.5}>
                    <Avatar variant="rounded" src={companyAPI.logoUrl(company.logo) || undefined} sx={{ bgcolor: 'grey.100' }}>
                      <Business color="action" />
                    </Avatar>
                    <Box>
                      <Typography fontWeight={500}>{company.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{company.address}</Typography>
                    </Box>
                  </Box>
                </TableCell>
                <TableCell>
                  <Typography variant="body2">{company.phone}</Typography>
                  <Typography variant="body2" color="text.secondary">{company.email}</Typography>
                </TableCell>
                <TableCell>{company.settings.taxPin}</TableCell>
                <TableCell>{company.settings.currency}</TableCell>
                <TableCell>{formatDate(company.createdAt)}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <Tooltip title="Edit">
                    <IconButton onClick={() => setDialog({ open: true, company })}><Edit fontSize="small" /></IconButton>
                  </Tooltip>
                  <Tooltip title="Delete">
                    <IconButton color="error" onClick={() => handleDelete(company)}><Delete fontSize="small" /></IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
            {companies.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 6, color: 'text.secondary' }}>No companies yet</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <CompanyDialog
        open={dialog.open}
        company={dialog.company}
        currencies={currencies}
        onClose={() => setDialog({ open: false, company: null })}
        onSaved={() => { setDialog({ open: false, company: null }); load(); }}
      />
    </Box>
  );
}
