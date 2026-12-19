import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, FormControl, Grid, InputAdornment, InputLabel, MenuItem, Select,
  TextField, Typography
} from '@mui/material';
import { Add, Search } from '@mui/icons-material';
import { clientAPI, companyAPI, documentAPI, errorMessage, userAPI } from '../../utils/api';
import DocumentCard from './DocumentCard';
import DocumentDetailsDialog, { WORKFLOW_LABELS } from './DocumentDetailsDialog';
import DocumentFormDialog from './DocumentFormDialog';

const SORTS = {
  newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
  amount: (a, b) => b.total_amount - a.total_amount,
  title: (a, b) => a.title.localeCompare(b.title)
};

const EMPTY_FILTERS = { search: '', type: 'all', workflow: 'all', favorites: false, from: '', to: '', sort: 'newest' };

function matchesFilters(doc, filters) {
  const term = filters.search.trim().toLowerCase();
  if (term && ![doc.title, doc.document_number, doc.client_name, doc.description, ...doc.tags]
    .some((value) => (value || '').toLowerCase().includes(term))) return false;
  if (filters.type !== 'all' && doc.type !== filters.type) return false;
  if (filters.workflow !== 'all' && doc.workflow !== filters.workflow) return false;
  if (filters.favorites && !doc.isFavorite) return false;
  const created = doc.createdAt.slice(0, 10);
  if (filters.from && created < filters.from) return false;
  if (filters.to && created > filters.to) return false;
  return true;
}

export default function DocumentsPage({ user, focusDocumentId, onFocusHandled }) {
  const [documents, setDocuments] = useState([]);
  const [types, setTypes] = useState({ types: [], commonFields: [], currency: 'KES' });
  const [clients, setClients] = useState([]);
  const [colleagues, setColleagues] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [selectedIds, setSelectedIds] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState({ open: false, typeName: null, existing: null });
  const [error, setError] = useState('');
  const [companyName, setCompanyName] = useState('');

  const typeByName = useMemo(() => Object.fromEntries(types.types.map((t) => [t.name, t])), [types]);
  const enabledTypes = types.types.filter((t) => t.enabled);

  const loadDocuments = useCallback(async () => {
    try {
      setDocuments(await documentAPI.getAll());
    } catch (err) {
      setError(errorMessage(err, 'Could not load documents'));
    }
  }, []);

  useEffect(() => {
    loadDocuments();
    Promise.all([documentAPI.getTypes(), clientAPI.getAll(), userAPI.getAll(), companyAPI.getMine()])
      .then(([typeData, clientList, userList, company]) => {
        setTypes(typeData);
        setClients(clientList);
        setColleagues(userList.filter((u) => u.status === 'active'));
        setCompanyName(company?.name || '');
      })
      .catch((err) => setError(errorMessage(err, 'Could not load the page')));
  }, [loadDocuments]);

  // Opening a document from a notification or another page.
  useEffect(() => {
    if (!focusDocumentId) return;
    setOpenId(focusDocumentId);
    onFocusHandled?.();
  }, [focusDocumentId, onFocusHandled]);

  const visible = useMemo(
    () => documents.filter((doc) => matchesFilters(doc, filters)).sort(SORTS[filters.sort]),
    [documents, filters]
  );
  const counts = useMemo(
    () => documents.reduce((acc, doc) => ({ ...acc, [doc.type]: (acc[doc.type] || 0) + 1 }), {}),
    [documents]
  );

  const setFilter = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));
  const openDoc = documents.find((d) => d.id === openId);

  const report = (fallback) => (err) => setError(err.response ? errorMessage(err, fallback) : err.message || fallback);

  const handleSaved = (saved) => {
    setForm({ open: false, typeName: null, existing: null });
    loadDocuments();
    setOpenId(saved.id);
  };

  const handleDelete = async (doc) => {
    if (!window.confirm(`Delete ${doc.document_number} "${doc.title}"? This cannot be undone.`)) return;
    await documentAPI.delete(doc.id).then(loadDocuments, report('Could not delete the document'));
  };

  const handleFavorite = (doc) => documentAPI.toggleFavorite(doc.id).then(loadDocuments, report('Could not update favourites'));

  const handleBulk = async (action) => {
    const chosen = documents.filter((d) => selectedIds.includes(d.id));
    if (action === 'delete' && !window.confirm(`Delete ${chosen.length} document(s)? This cannot be undone.`)) return;
    try {
      for (const doc of chosen) {
        if (action === 'delete') await documentAPI.delete(doc.id);
        else if (!doc.isFavorite) await documentAPI.toggleFavorite(doc.id);
      }
      setSelectedIds([]);
    } catch (err) {
      report('Some documents could not be updated')(err);
    }
    loadDocuments();
  };

  const toggleSelected = (id) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={3} gap={2} flexWrap="wrap">
        <Box>
          <Typography variant="h4">Documents</Typography>
          <Typography color="text.secondary">Quotations, orders, invoices, receipts and delivery notes</Typography>
        </Box>
        <Box display="flex" gap={1} flexWrap="wrap">
          {enabledTypes.map((type) => (
            <Button
              key={type.name}
              variant="outlined"
              startIcon={<Add />}
              onClick={() => setForm({ open: true, typeName: type.name, existing: null })}
            >
              {type.name}
            </Button>
          ))}
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Grid container spacing={2} sx={{ mb: 3 }}>
        {enabledTypes.map((type) => (
          <Grid item xs={6} sm={4} md key={type.name}>
            <Card
              sx={{ p: 2, textAlign: 'center', cursor: 'pointer', borderColor: filters.type === type.name ? 'primary.main' : undefined }}
              onClick={() => setFilter('type', filters.type === type.name ? 'all' : type.name)}
            >
              <Typography variant="h4" color="primary.main" fontWeight={700}>{counts[type.name] || 0}</Typography>
              <Typography variant="body2" color="text.secondary">{type.heading}</Typography>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card sx={{ p: 2, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search title, number, client or tag"
              value={filters.search}
              onChange={(e) => setFilter('search', e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><Search /></InputAdornment> }}
            />
          </Grid>
          <Grid item xs={6} md={2}>
            <FormControl fullWidth size="small">
              <InputLabel>Type</InputLabel>
              <Select label="Type" value={filters.type} onChange={(e) => setFilter('type', e.target.value)}>
                <MenuItem value="all">All types</MenuItem>
                {types.types.map((t) => <MenuItem key={t.name} value={t.name}>{t.name}</MenuItem>)}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6} md={2}>
            <FormControl fullWidth size="small">
              <InputLabel>Status</InputLabel>
              <Select label="Status" value={filters.workflow} onChange={(e) => setFilter('workflow', e.target.value)}>
                <MenuItem value="all">Any status</MenuItem>
                {Object.entries(WORKFLOW_LABELS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6} md={2}>
            <TextField label="From" type="date" size="small" fullWidth value={filters.from}
              onChange={(e) => setFilter('from', e.target.value)} InputLabelProps={{ shrink: true }} />
          </Grid>
          <Grid item xs={6} md={2}>
            <TextField label="To" type="date" size="small" fullWidth value={filters.to}
              onChange={(e) => setFilter('to', e.target.value)} InputLabelProps={{ shrink: true }} />
          </Grid>
          <Grid item xs={12} md={1}>
            <FormControl fullWidth size="small">
              <InputLabel>Sort</InputLabel>
              <Select label="Sort" value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)}>
                <MenuItem value="newest">Newest</MenuItem>
                <MenuItem value="oldest">Oldest</MenuItem>
                <MenuItem value="amount">Amount</MenuItem>
                <MenuItem value="title">Title</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        </Grid>
        <Box display="flex" alignItems="center" gap={1} mt={2} flexWrap="wrap">
          <Typography variant="body2" color="text.secondary" sx={{ mr: 'auto' }}>
            Showing {visible.length} of {documents.length}
          </Typography>
          <Button size="small" variant={filters.favorites ? 'contained' : 'text'} onClick={() => setFilter('favorites', !filters.favorites)}>
            Favourites only
          </Button>
          {JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS) && (
            <Button size="small" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</Button>
          )}
          {selectedIds.length > 0 && (
            <>
              <Typography variant="body2">{selectedIds.length} selected</Typography>
              <Button size="small" onClick={() => handleBulk('favorite')}>Add to favourites</Button>
              {user.role === 'manager' && (
                <Button size="small" color="error" onClick={() => handleBulk('delete')}>Delete</Button>
              )}
              <Button size="small" onClick={() => setSelectedIds([])}>Clear selection</Button>
            </>
          )}
        </Box>
      </Card>

      <Grid container spacing={2}>
        {visible.map((doc) => (
          <Grid item xs={12} sm={6} lg={4} key={doc.id}>
            <DocumentCard
              doc={doc}
              pricing={typeByName[doc.type]?.pricing}
              selected={selectedIds.includes(doc.id)}
              canDelete={user.role === 'manager'}
              onSelect={toggleSelected}
              onOpen={(d) => setOpenId(d.id)}
              onPdf={(d) => documentAPI.downloadPDF(d.id).catch(report('Could not create the PDF'))}
              onFavorite={handleFavorite}
              onDelete={handleDelete}
            />
          </Grid>
        ))}
      </Grid>

      {documents.length > 0 && visible.length === 0 && (
        <Typography color="text.secondary" align="center" sx={{ py: 6 }}>No documents match these filters.</Typography>
      )}
      {documents.length === 0 && (
        <Card sx={{ p: 6, textAlign: 'center' }}>
          <Typography variant="h6">No documents yet</Typography>
          <Typography color="text.secondary">Use the buttons above to create your first one.</Typography>
        </Card>
      )}

      {openDoc && (
        <DocumentDetailsDialog
          doc={openDoc}
          typeDef={typeByName[openDoc.type]}
          commonFields={types.commonFields}
          user={user}
          colleagues={colleagues}
          clients={clients}
          companyName={companyName}
          onClose={() => setOpenId(null)}
          onChanged={loadDocuments}
          onEdit={(d) => setForm({ open: true, typeName: d.type, existing: d })}
        />
      )}

      <DocumentFormDialog
        open={form.open}
        typeDef={typeByName[form.typeName]}
        commonFields={types.commonFields}
        existing={form.existing}
        clients={clients}
        currency={types.currency}
        onClientCreated={(client) => setClients((prev) => [...prev, client].sort((a, b) => a.name.localeCompare(b.name)))}
        onClose={() => setForm({ open: false, typeName: null, existing: null })}
        onSaved={handleSaved}
      />
    </Box>
  );
}
