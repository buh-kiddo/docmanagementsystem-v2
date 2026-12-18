import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Alert,
  Chip,
  IconButton,
  Card,
  CardContent,
  Grid
} from '@mui/material';
import { Add, Delete, GetApp, Assignment, Person, PictureAsPdf } from '@mui/icons-material';
import { documentAPI, clientAPI } from '../utils/auth';
import DocumentCreation from './DocumentCreation';

const DocumentManagement = ({ user }) => {
  const [documents, setDocuments] = useState([]);
  const [filteredDocuments, setFilteredDocuments] = useState([]);
  const [clients, setClients] = useState([]);
  const [open, setOpen] = useState(false);
  const [createDialog, setCreateDialog] = useState(false);
  const [selectedDocType, setSelectedDocType] = useState('');
  const [projectDialog, setProjectDialog] = useState(false);
  const [templateDialog, setTemplateDialog] = useState(false);
  const [viewDialog, setViewDialog] = useState(false);
  const [clientData, setClientData] = useState({ name: '', email: '', phone: '', address: '', selectedType: '' });
  const [projectData, setProjectData] = useState({ 
    isWalkIn: false, 
    shippingAddress: '', 
    projectReference: '', 
    projectName: '', 
    briefDescription: '' 
  });
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [formData, setFormData] = useState({
    title: '',
    type: '',
    description: '',
    file: null,
    tags: [],
    category: '',
    templateFields: {}
  });
  const [newTag, setNewTag] = useState('');
  const [categories] = useState(['General', 'Financial', 'Legal', 'Operations', 'HR']);
  const [templates] = useState({
    'Quotation': {
      title: 'Quotation - [Client Name]',
      description: 'Professional quotation document',
      fields: {
        billTo: { label: 'Bill To', type: 'textarea', section: 'transaction' },
        from: { label: 'From', type: 'textarea', section: 'transaction' },
        shippingAddress: { label: 'Shipping Address', type: 'textarea', section: 'transaction' },
        quotationNumber: { label: 'Quotation Number', type: 'text', section: 'details', required: true },
        issueDate: { label: 'Issue Date', type: 'date', section: 'details' },
        validUntil: { label: 'Valid Until', type: 'date', section: 'details' },
        reference: { label: 'Reference', type: 'text', section: 'details' },
        preparedBy: { label: 'Prepared By', type: 'text', section: 'details' },
        items: { label: 'Items', type: 'items', section: 'items' },
        terms: { label: 'Terms & Conditions', type: 'textarea', section: 'additional' },
        notes: { label: 'Notes', type: 'textarea', section: 'additional' }
      }
    },
    'Invoice': {
      title: 'Invoice - [Client Name]',
      description: 'Professional invoice document',
      fields: {
        billTo: { label: 'Bill To', type: 'textarea', section: 'transaction' },
        from: { label: 'From', type: 'textarea', section: 'transaction' },
        invoiceNumber: { label: 'Invoice Number', type: 'text', section: 'details', required: true },
        invoiceDate: { label: 'Invoice Date', type: 'date', section: 'details' },
        dueDate: { label: 'Due Date', type: 'date', section: 'details' },
        poNumber: { label: 'PO Number', type: 'text', section: 'details' },
        items: { label: 'Items', type: 'items', section: 'items' },
        paymentTerms: { label: 'Payment Terms', type: 'textarea', section: 'payment' },
        bankDetails: { label: 'Bank Details', type: 'textarea', section: 'payment' }
      }
    },
    'Receipt': {
      title: 'Receipt - [Client Name]',
      description: 'Payment receipt confirmation',
      fields: {
        receiptNumber: { label: 'Receipt Number', type: 'text', section: 'details', required: true },
        receiptDate: { label: 'Receipt Date', type: 'date', section: 'details' },
        receivedFrom: { label: 'Received From', type: 'textarea', section: 'details' },
        amountReceived: { label: 'Amount Received', type: 'number', section: 'payment' },
        paymentMethod: { label: 'Payment Method', type: 'select', options: ['Cash', 'Cheque', 'Bank Transfer', 'Card'], section: 'payment' },
        paymentFor: { label: 'Payment For', type: 'textarea', section: 'payment' },
        receivedBy: { label: 'Received By', type: 'text', section: 'additional' }
      }
    },
    'L.P.O': {
      title: 'Local Purchase Order - [Supplier Name]',
      description: 'Local purchase order document',
      fields: {
        lpoNumber: { label: 'LPO Number', type: 'text', section: 'details', required: true },
        orderDate: { label: 'Order Date', type: 'date', section: 'details' },
        supplierName: { label: 'Supplier Name', type: 'textarea', section: 'supplier' },
        deliveryDate: { label: 'Required Delivery Date', type: 'date', section: 'delivery' },
        deliveryAddress: { label: 'Delivery Address', type: 'textarea', section: 'delivery' },
        items: { label: 'Items', type: 'items', section: 'items' },
        approvedBy: { label: 'Approved By', type: 'text', section: 'authorization' }
      }
    },
    'Delivery Note': {
      title: 'Delivery Note - [Client Name]',
      description: 'Delivery confirmation document',
      fields: {
        deliveryNumber: { label: 'Delivery Note Number', type: 'text', section: 'details', required: true },
        deliveryDate: { label: 'Delivery Date', type: 'date', section: 'details' },
        deliverTo: { label: 'Deliver To', type: 'textarea', section: 'delivery' },
        deliveryAddress: { label: 'Delivery Address', type: 'textarea', section: 'delivery' },
        carrier: { label: 'Carrier/Driver', type: 'text', section: 'shipment' },
        items: { label: 'Items Delivered', type: 'items', section: 'items' },
        receivedBy: { label: 'Received By', type: 'text', section: 'confirmation' }
      }
    }
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchFilters, setSearchFilters] = useState({ dateFrom: '', dateTo: '', workflow: '', hasFile: '' });
  const [recentDocs, setRecentDocs] = useState([]);
  const [favoriteDocs, setFavoriteDocs] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [selectedDocs, setSelectedDocs] = useState([]);
  const [bulkAction, setBulkAction] = useState('');
  const [advancedSearch, setAdvancedSearch] = useState(false);
  const [showComments, setShowComments] = useState({});

  const documentTypes = [
    'Quotation',
    'L.P.O',
    'Invoice',
    'Receipt',
    'Delivery Note'
  ];

  useEffect(() => {
    fetchDocuments();
    fetchClients();
  }, []);

  useEffect(() => {
    let filtered = [...documents];
    
    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(doc => 
        (doc.title || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (doc.description || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (doc.document_number || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (doc.client_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        doc.tags?.some(tag => String(tag).toLowerCase().includes(searchTerm.toLowerCase()))
      );
    }
    
    // Advanced filters
    if (searchFilters.dateFrom) {
      filtered = filtered.filter(doc => new Date(doc.createdAt) >= new Date(searchFilters.dateFrom));
    }
    if (searchFilters.dateTo) {
      filtered = filtered.filter(doc => new Date(doc.createdAt) <= new Date(searchFilters.dateTo));
    }
    if (searchFilters.workflow) {
      filtered = filtered.filter(doc => doc.workflow === searchFilters.workflow);
    }
    if (searchFilters.hasFile) {
      filtered = filtered.filter(doc => searchFilters.hasFile === 'yes' ? doc.fileName : !doc.fileName);
    }
    
    // Type filter
    if (filterType !== 'all') {
      filtered = filtered.filter(doc => doc.type === filterType);
    }
    
    // Sort
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'newest':
          return new Date(b.createdAt) - new Date(a.createdAt);
        case 'oldest':
          return new Date(a.createdAt) - new Date(b.createdAt);
        case 'title':
          return a.title.localeCompare(b.title);
        case 'type':
          return a.type.localeCompare(b.type);
        default:
          return 0;
      }
    });
    
    setFilteredDocuments(filtered);
    
    // Update recent and favorite docs
    const recent = [...documents]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 5);
    setRecentDocs(recent);
    
    const favorites = documents.filter(doc => doc.favorites?.includes(user.id));
    setFavoriteDocs(favorites);
  }, [documents, searchTerm, filterType, sortBy, user.id, searchFilters]);

  const fetchDocuments = async () => {
    try {
      const data = await documentAPI.getAll();
      setDocuments(data);
    } catch (error) {
      setError('Failed to fetch documents');
    }
  };

  const fetchClients = async () => {
    try {
      const data = await clientAPI.getAll();
      setClients(data);
    } catch (error) {
      console.error('Failed to fetch clients:', error);
    }
  };

  const handleSubmit = async (documentData) => {
    setLoading(true);
    setError('');

    try {
      const formDataToSend = new FormData();
      Object.keys(documentData).forEach(key => {
        if (documentData[key] !== null && documentData[key] !== undefined) {
          formDataToSend.append(key, documentData[key]);
        }
      });

      await documentAPI.create(formDataToSend);
      fetchDocuments();
    } catch (error) {
      setError(error.response?.data?.message || 'Failed to create document');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDocument = (type) => {
    setSelectedDocType(type);
    setCreateDialog(true);
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this document?')) {
      try {
        await documentAPI.delete(id);
        fetchDocuments();
      } catch (error) {
        setError(error.response?.data?.message || 'Failed to delete document');
      }
    }
  };

  const addTag = () => {
    if (newTag && !formData.tags.includes(newTag)) {
      setFormData({ ...formData, tags: [...formData.tags, newTag] });
      setNewTag('');
    }
  };

  const removeTag = (tagToRemove) => {
    setFormData({ ...formData, tags: formData.tags.filter(tag => tag !== tagToRemove) });
  };

  const toggleFavorite = async (docId) => {
    try {
      await documentAPI.toggleFavorite(docId);
      fetchDocuments();
    } catch (error) {
      setError('Failed to toggle favorite');
    }
  };

  const addComment = async (docId) => {
    if (!commentText.trim()) return;
    try {
      await documentAPI.addComment(docId, commentText);
      setCommentText('');
      fetchDocuments();
    } catch (error) {
      setError('Failed to add comment');
    }
  };

  const handleSelectDoc = (docId) => {
    setSelectedDocs(prev => 
      prev.includes(docId) 
        ? prev.filter(id => id !== docId)
        : [...prev, docId]
    );
  };

  const handleBulkAction = async () => {
    if (!bulkAction || selectedDocs.length === 0) return;
    
    try {
      if (bulkAction === 'delete' && user.role === 'manager') {
        for (const docId of selectedDocs) {
          await documentAPI.delete(docId);
        }
      } else if (bulkAction === 'favorite') {
        for (const docId of selectedDocs) {
          await documentAPI.toggleFavorite(docId);
        }
      }
      setSelectedDocs([]);
      setBulkAction('');
      fetchDocuments();
    } catch (error) {
      setError('Bulk action failed');
    }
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

  const handleView = (doc) => {
    setSelectedDoc(doc);
    setViewDialog(true);
  };

  const getDocumentStats = () => {
    const stats = {};
    documentTypes.forEach(type => {
      stats[type] = documents.filter(doc => doc.type === type).length;
    });
    return stats;
  };

  const stats = getDocumentStats();

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={4}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>Document Management</Typography>
          <Typography variant="body1" color="text.secondary">
            Manage and organize your company documents
          </Typography>
        </Box>
        <Box display="flex" gap={1}>
          {documentTypes.map(type => (
            <Button
              key={type}
              variant="outlined"
              size="small"
              onClick={() => handleCreateDocument(type)}
              sx={{ borderRadius: 2 }}
            >
              {type}
            </Button>
          ))}
        </Box>
      </Box>

      {/* Document Stats */}
      <Grid container spacing={2} sx={{ mb: 4 }}>
        {Object.entries(stats).map(([type, count]) => (
          <Grid item xs={6} sm={4} md={2.4} key={type}>
            <Card sx={{ textAlign: 'center', p: 2 }}>
              <Typography variant="h4" color="primary.main" sx={{ fontWeight: 700 }}>
                {count}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {type}
              </Typography>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Search and Filters */}
      <Card sx={{ p: 3, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              placeholder="Search documents..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: <Add sx={{ mr: 1, color: 'text.secondary' }} />
              }}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth>
              <InputLabel>Filter by Type</InputLabel>
              <Select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                label="Filter by Type"
              >
                <MenuItem value="all">All Types</MenuItem>
                {documentTypes.map(type => (
                  <MenuItem key={type} value={type}>{type}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth>
              <InputLabel>Sort by</InputLabel>
              <Select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                label="Sort by"
              >
                <MenuItem value="newest">Newest First</MenuItem>
                <MenuItem value="oldest">Oldest First</MenuItem>
                <MenuItem value="title">Title A-Z</MenuItem>
                <MenuItem value="type">Type</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={2}>
            <Box textAlign="center">
              <Typography variant="body2" color="text.secondary">
                {filteredDocuments.length} of {documents.length} documents
              </Typography>
              <Typography variant="caption" color="primary">
                {favoriteDocs.length} favorites
              </Typography>
              <Button 
                size="small" 
                onClick={() => setAdvancedSearch(!advancedSearch)}
                sx={{ display: 'block', mt: 1 }}
              >
                {advancedSearch ? 'Hide' : 'Advanced'}
              </Button>
            </Box>
          </Grid>
        </Grid>
        
        {/* Bulk Actions */}
        {selectedDocs.length > 0 && (
          <Box display="flex" gap={2} alignItems="center" mt={2}>
            <Typography variant="body2">{selectedDocs.length} selected</Typography>
            <FormControl size="small">
              <Select
                value={bulkAction}
                onChange={(e) => setBulkAction(e.target.value)}
                displayEmpty
              >
                <MenuItem value="">Choose action</MenuItem>
                <MenuItem value="favorite">Toggle Favorite</MenuItem>
                {user.role === 'manager' && <MenuItem value="delete">Delete</MenuItem>}
              </Select>
            </FormControl>
            <Button size="small" onClick={handleBulkAction}>Apply</Button>
            <Button size="small" onClick={() => setSelectedDocs([])}>Clear</Button>
          </Box>
        )}
        
        {/* Advanced Search */}
        {advancedSearch && (
          <Card sx={{ p: 2, mb: 2 }}>
            <Typography variant="h6" gutterBottom>Advanced Search</Typography>
            <Grid container spacing={2}>
              <Grid item xs={6} md={3}>
                <TextField
                  fullWidth
                  size="small"
                  label="Date From"
                  type="date"
                  value={searchFilters.dateFrom}
                  onChange={(e) => setSearchFilters({...searchFilters, dateFrom: e.target.value})}
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={6} md={3}>
                <TextField
                  fullWidth
                  size="small"
                  label="Date To"
                  type="date"
                  value={searchFilters.dateTo}
                  onChange={(e) => setSearchFilters({...searchFilters, dateTo: e.target.value})}
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={6} md={3}>
                <FormControl fullWidth size="small">
                  <InputLabel>Workflow</InputLabel>
                  <Select
                    value={searchFilters.workflow}
                    onChange={(e) => setSearchFilters({...searchFilters, workflow: e.target.value})}
                    label="Workflow"
                  >
                    <MenuItem value="">All</MenuItem>
                    <MenuItem value="draft">Draft</MenuItem>
                    <MenuItem value="review">Review</MenuItem>
                    <MenuItem value="approved">Approved</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6} md={3}>
                <FormControl fullWidth size="small">
                  <InputLabel>Has File</InputLabel>
                  <Select
                    value={searchFilters.hasFile}
                    onChange={(e) => setSearchFilters({...searchFilters, hasFile: e.target.value})}
                    label="Has File"
                  >
                    <MenuItem value="">All</MenuItem>
                    <MenuItem value="yes">With File</MenuItem>
                    <MenuItem value="no">No File</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          </Card>
        )}
      </Card>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* Document Grid View */}
      <Grid container spacing={3}>
        {filteredDocuments.map((doc) => (
          <Grid item xs={12} sm={6} md={4} key={doc.id}>
            <Card sx={{ 
              height: '100%', 
              display: 'flex', 
              flexDirection: 'column',
              transition: 'all 0.2s ease',
              border: selectedDocs.includes(doc.id) ? '2px solid' : '1px solid',
              borderColor: selectedDocs.includes(doc.id) ? 'primary.main' : 'divider',
              '&:hover': {
                transform: 'translateY(-4px)',
                boxShadow: '0 8px 25px rgba(0,0,0,0.1)'
              }
            }}>
              <CardContent sx={{ flexGrow: 1, p: 3 }}>
                <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={2}>
                  <input
                    type="checkbox"
                    checked={selectedDocs.includes(doc.id)}
                    onChange={() => handleSelectDoc(doc.id)}
                    style={{ marginRight: 8 }}
                  />
                  <Chip 
                    label={doc.type} 
                    color={getTypeColor(doc.type)}
                    size="small"
                    sx={{ fontWeight: 500 }}
                  />
                  <Typography variant="caption" color="text.secondary">
                    {new Date(doc.createdAt).toLocaleDateString()}
                  </Typography>
                </Box>
                
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 1, lineHeight: 1.3 }}>
                  {doc.title}
                </Typography>
                
                {doc.document_number && (
                  <Typography variant="body2" color="primary" sx={{ fontWeight: 500, mb: 1 }}>
                    #{doc.document_number}
                  </Typography>
                )}
                
                {doc.client_name && (
                  <Box display="flex" alignItems="center" gap={0.5} mb={1}>
                    <Person fontSize="small" color="action" />
                    <Typography variant="body2" color="text.secondary">
                      {doc.client_name}
                    </Typography>
                  </Box>
                )}
                
                {doc.total_amount > 0 && (
                  <Typography variant="h6" color="success.main" sx={{ fontWeight: 600, mb: 1 }}>
                    ${doc.total_amount}
                  </Typography>
                )}
                
                <Typography 
                  variant="body2" 
                  color="text.secondary" 
                  sx={{ 
                    mb: 3,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden'
                  }}
                >
                  {doc.description || 'No description'}
                </Typography>
                
                {/* Tags and Category */}
                <Box sx={{ mb: 2 }}>
                  {doc.category && (
                    <Chip 
                      label={doc.category} 
                      size="small" 
                      variant="outlined"
                      sx={{ mr: 1, mb: 1 }}
                    />
                  )}
                  {doc.tags && doc.tags.map(tag => (
                    <Chip 
                      key={tag} 
                      label={tag} 
                      size="small" 
                      color="primary"
                      variant="outlined"
                      sx={{ mr: 0.5, mb: 0.5 }}
                    />
                  ))}
                </Box>
                
                <Box display="flex" gap={1} flexWrap="wrap" alignItems="center">
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleView(doc)}
                    sx={{ borderRadius: 1.5 }}
                  >
                    View
                  </Button>
                  
                  {doc.workflow && (
                    <Chip 
                      label={doc.workflow} 
                      size="small"
                      color={doc.workflow === 'approved' ? 'success' : doc.workflow === 'draft' ? 'default' : 'warning'}
                      icon={<Assignment />}
                    />
                  )}
                  
                  <IconButton
                    size="small"
                    onClick={() => toggleFavorite(doc.id)}
                    color={doc.favorites?.includes(user.id) ? 'error' : 'default'}
                  >
                    ❤️
                  </IconButton>
                  
                  <Button
                    size="small"
                    onClick={() => setShowComments({...showComments, [doc.id]: !showComments[doc.id]})}
                  >
                    💬 {doc.comments?.length || 0}
                  </Button>
                  
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<PictureAsPdf />}
                    onClick={() => documentAPI.downloadPDF(doc.id)}
                    sx={{ borderRadius: 1.5, bgcolor: 'error.main', '&:hover': { bgcolor: 'error.dark' } }}
                  >
                    PDF
                  </Button>
                  
                  {doc.file_name && (
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<GetApp />}
                      onClick={() => documentAPI.downloadFile(doc.id, doc.file_name)}
                      sx={{ borderRadius: 1.5 }}
                    >
                      File
                    </Button>
                  )}
                  
                  {user.role === 'manager' && (
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => handleDelete(doc.id)}
                      sx={{ ml: 'auto' }}
                    >
                      <Delete />
                    </IconButton>
                  )}
                </Box>
                
                {/* Comments Section */}
                {showComments[doc.id] && (
                  <Box sx={{ mt: 2, p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>Comments</Typography>
                    {doc.comments?.map(comment => (
                      <Box key={comment.id} sx={{ mb: 1, p: 1, bgcolor: 'white', borderRadius: 1 }}>
                        <Typography variant="caption" color="primary">{comment.username}</Typography>
                        <Typography variant="body2">{comment.text}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {new Date(comment.createdAt).toLocaleString()}
                        </Typography>
                      </Box>
                    ))}
                    <Box display="flex" gap={1} mt={1}>
                      <TextField
                        size="small"
                        placeholder="Add comment..."
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        sx={{ flexGrow: 1 }}
                      />
                      <Button size="small" onClick={() => addComment(doc.id)}>Add</Button>
                    </Box>
                  </Box>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
      
      {filteredDocuments.length === 0 && (
        <Card sx={{ p: 6, textAlign: 'center' }}>
          <Typography variant="h6" color="text.secondary" gutterBottom>
            No documents found
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {searchTerm || filterType !== 'all' 
              ? 'Try adjusting your search or filters'
              : 'Start by adding your first document'
            }
          </Typography>
        </Card>
      )}

      {/* Project Information Dialog */}
      <Dialog open={projectDialog} onClose={() => setProjectDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ bgcolor: 'primary.main', color: 'white', py: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 600 }}>
            📋 Project Information (Optional)
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ p: 3 }}>
          <Box sx={{ mb: 3 }}>
            <Box display="flex" alignItems="center" sx={{ mb: 2 }}>
              <input
                type="checkbox"
                checked={projectData.isWalkIn}
                onChange={(e) => setProjectData({ ...projectData, isWalkIn: e.target.checked })}
                style={{ marginRight: 8 }}
              />
              <Typography variant="body1" sx={{ fontWeight: 500 }}>This is a walk-in client</Typography>
            </Box>
            <Typography variant="caption" color="text.secondary">
              Check this if the client is not registered in the system
            </Typography>
          </Box>

          {/* Client Details - Only show when walk-in is checked */}
          {projectData.isWalkIn && (
            <>
              <TextField
                label="Client Name"
                fullWidth
                variant="outlined"
                value={clientData.name}
                onChange={(e) => setClientData({ ...clientData, name: e.target.value })}
                sx={{ mb: 2 }}
              />
              
              <TextField
                label="Client Email"
                fullWidth
                variant="outlined"
                value={clientData.email}
                onChange={(e) => setClientData({ ...clientData, email: e.target.value })}
                sx={{ mb: 2 }}
              />
              
              <TextField
                label="Client Phone"
                fullWidth
                variant="outlined"
                value={clientData.phone}
                onChange={(e) => setClientData({ ...clientData, phone: e.target.value })}
                sx={{ mb: 2 }}
              />
              
              <TextField
                label="Client Address"
                fullWidth
                multiline
                rows={2}
                variant="outlined"
                value={clientData.address}
                onChange={(e) => setClientData({ ...clientData, address: e.target.value })}
                sx={{ mb: 2 }}
              />
              
              <FormControl fullWidth variant="outlined" sx={{ mb: 2 }}>
                <InputLabel>Document Type</InputLabel>
                <Select
                  value={clientData.selectedType}
                  onChange={(e) => setClientData({ ...clientData, selectedType: e.target.value })}
                  label="Document Type"
                >
                  {documentTypes.map((type) => (
                    <MenuItem key={type} value={type}>
                      {type}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <TextField
                label="Shipping Address (Optional)"
                fullWidth
                multiline
                rows={2}
                variant="outlined"
                value={projectData.shippingAddress}
                onChange={(e) => setProjectData({ ...projectData, shippingAddress: e.target.value })}
                placeholder="Enter shipping address if different from billing address"
                sx={{ mb: 2 }}
              />
            </>
          )}

          <TextField
            label="Project Reference"
            fullWidth
            variant="outlined"
            value={projectData.projectReference}
            onChange={(e) => setProjectData({ ...projectData, projectReference: e.target.value })}
            placeholder="e.g., PRJ-2025-001"
            sx={{ mb: 1 }}
          />
          <Typography variant="caption" color="text.secondary" sx={{ mb: 2, display: 'block' }}>
            A unique reference number for this project
          </Typography>

          <TextField
            label="Project Name"
            fullWidth
            variant="outlined"
            value={projectData.projectName}
            onChange={(e) => setProjectData({ ...projectData, projectName: e.target.value })}
            placeholder="e.g., Website Redesign"
            sx={{ mb: 2 }}
          />

          <TextField
            label="Brief Description"
            fullWidth
            multiline
            rows={3}
            variant="outlined"
            value={projectData.briefDescription}
            onChange={(e) => setProjectData({ ...projectData, briefDescription: e.target.value })}
            placeholder="Brief description of the project"
          />
        </DialogContent>
        <DialogActions sx={{ p: 3, flexDirection: 'column', gap: 1 }}>
          <Button 
            onClick={() => {
              const template = templates[clientData.selectedType];
              const templateFields = {};
              Object.keys(template?.fields || {}).forEach(field => {
                if (field === 'billTo' || field === 'receivedFrom' || field === 'deliverTo') {
                  templateFields[field] = `${clientData.name}\n${clientData.email}\n${clientData.phone}\n${clientData.address}`;
                } else if (field === 'from') {
                  templateFields[field] = 'Your Company Name\nYour Address\nYour Contact Info';
                } else if (field === 'shippingAddress' || field === 'deliveryAddress') {
                  templateFields[field] = projectData.shippingAddress || clientData.address;
                } else if (field === 'reference') {
                  templateFields[field] = projectData.projectReference;
                } else if (field === 'preparedBy') {
                  templateFields[field] = user.username;
                } else {
                  templateFields[field] = '';
                }
              });
              setFormData({
                title: template?.title?.replace('[Client Name]', clientData.name) || '',
                type: clientData.selectedType,
                description: projectData.briefDescription || template?.description || '',
                file: null,
                tags: projectData.projectReference ? [projectData.projectReference] : [],
                category: '',
                templateFields
              });
              setProjectDialog(false);
              setTemplateDialog(true);
            }}
            variant="contained"
            fullWidth
            size="large"
            sx={{ bgcolor: 'primary.main' }}
          >
            ➡️ Continue to Document
          </Button>
          <Button 
            onClick={() => setProjectDialog(false)}
            variant="outlined"
            fullWidth
            size="large"
          >
            ⬅️ Cancel
          </Button>
          <Button 
            onClick={() => {
              const template = templates[clientData.selectedType];
              const templateFields = {};
              Object.keys(template?.fields || {}).forEach(field => {
                if (field === 'billTo' || field === 'receivedFrom' || field === 'deliverTo') {
                  templateFields[field] = `${clientData.name}\n${clientData.email}\n${clientData.phone}\n${clientData.address}`;
                } else if (field === 'from') {
                  templateFields[field] = 'Your Company Name\nYour Address\nYour Contact Info';
                } else if (field === 'shippingAddress' || field === 'deliveryAddress') {
                  templateFields[field] = clientData.address;
                } else if (field === 'preparedBy') {
                  templateFields[field] = user.username;
                } else {
                  templateFields[field] = '';
                }
              });
              setFormData({
                title: template?.title?.replace('[Client Name]', clientData.name) || '',
                type: clientData.selectedType,
                description: template?.description || '',
                file: null,
                tags: [],
                category: '',
                templateFields
              });
              setProjectDialog(false);
              setTemplateDialog(true);
            }}
            color="primary"
            sx={{ textDecoration: 'underline' }}
          >
            Skip Project Information
          </Button>
        </DialogActions>
      </Dialog>

      {/* Document Template Dialog */}
      <Dialog open={templateDialog} onClose={() => setTemplateDialog(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          <Typography variant="h5" sx={{ fontWeight: 600 }}>
            {formData.type} Template
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Create a new {formData.type.toLowerCase()} document
          </Typography>
        </DialogTitle>
        <DialogContent>
          <Grid container spacing={3}>
            {/* Document Header */}
            <Grid item xs={12}>
              <Typography variant="h6" sx={{ mb: 2, color: 'primary.main' }}>Document Information</Typography>
            </Grid>
            <Grid item xs={12} sm={8}>
              <TextField
                label="Document Title"
                fullWidth
                variant="outlined"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                sx={{ mb: 1 }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <FormControl fullWidth variant="outlined">
                <InputLabel>Category</InputLabel>
                <Select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  label="Category"
                >
                  {categories.map(cat => (
                    <MenuItem key={cat} value={cat}>{cat}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            
            {/* Template-Specific Fields */}
            {formData.type && templates[formData.type]?.fields && (
              (() => {
                const groupedFields = Object.entries(templates[formData.type].fields).reduce((acc, [fieldKey, fieldConfig]) => {
                  if (!acc[fieldConfig.section]) acc[fieldConfig.section] = [];
                  acc[fieldConfig.section].push([fieldKey, fieldConfig]);
                  return acc;
                }, {});
                
                return Object.entries(groupedFields).map(([sectionName, fields]) => (
                  <React.Fragment key={sectionName}>
                    <Grid item xs={12}>
                      <Typography variant="h6" sx={{ mb: 2, mt: 2, color: 'primary.main' }}>
                        {sectionName === 'transaction' ? 'Transaction Details' :
                         sectionName === 'details' ? `${formData.type} Details` :
                         sectionName === 'items' ? 'Line Items' :
                         sectionName === 'payment' ? 'Payment Information' :
                         sectionName === 'supplier' ? 'Supplier Information' :
                         sectionName === 'delivery' ? 'Delivery Information' :
                         sectionName === 'shipment' ? 'Shipment Details' :
                         sectionName === 'authorization' ? 'Authorization' :
                         sectionName === 'confirmation' ? 'Confirmation' :
                         sectionName === 'additional' ? 'Additional Information' : sectionName}
                      </Typography>
                    </Grid>
                    {fields.map(([fieldKey, fieldConfig]) => {
                      if (fieldConfig.type === 'items') {
                        return (
                          <Grid item xs={12} key={fieldKey}>
                            <Box sx={{ border: '1px solid', borderColor: 'primary.main', borderRadius: 1, p: 2, bgcolor: 'primary.50' }}>
                              <Typography variant="body1" sx={{ fontWeight: 600, mb: 2, color: 'primary.main' }}>Items/Services</Typography>
                              <TextField
                                fullWidth
                                multiline
                                rows={4}
                                placeholder="Item description | Qty | Rate | Amount\nExample: Website Design | 1 | 500.00 | 500.00"
                                value={formData.templateFields[fieldKey] || ''}
                                onChange={(e) => setFormData({
                                  ...formData,
                                  templateFields: {
                                    ...formData.templateFields,
                                    [fieldKey]: e.target.value
                                  }
                                })}
                                sx={{ bgcolor: 'white' }}
                              />
                            </Box>
                          </Grid>
                        );
                      }
                      
                      const gridSize = fieldConfig.type === 'textarea' ? 12 : 6;
                      
                      return (
                        <Grid item xs={12} sm={gridSize} key={fieldKey}>
                          {fieldConfig.type === 'select' ? (
                            <FormControl fullWidth variant="outlined">
                              <InputLabel>{fieldConfig.label}</InputLabel>
                              <Select
                                value={formData.templateFields[fieldKey] || ''}
                                onChange={(e) => setFormData({
                                  ...formData,
                                  templateFields: {
                                    ...formData.templateFields,
                                    [fieldKey]: e.target.value
                                  }
                                })}
                                label={fieldConfig.label}
                              >
                                {fieldConfig.options?.map(option => (
                                  <MenuItem key={option} value={option}>{option}</MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          ) : (
                            <TextField
                              label={fieldConfig.label}
                              fullWidth
                              variant="outlined"
                              multiline={fieldConfig.type === 'textarea'}
                              rows={fieldConfig.type === 'textarea' ? 3 : 1}
                              type={fieldConfig.type === 'date' ? 'date' : fieldConfig.type === 'number' ? 'number' : 'text'}
                              value={formData.templateFields[fieldKey] || ''}
                              onChange={(e) => setFormData({
                                ...formData,
                                templateFields: {
                                  ...formData.templateFields,
                                  [fieldKey]: e.target.value
                                }
                              })}
                              InputLabelProps={fieldConfig.type === 'date' ? { shrink: true } : {}}
                              required={fieldConfig.required}
                            />
                          )}
                        </Grid>
                      );
                    })}
                  </React.Fragment>
                ));
              })()
            )}
            
            {/* Description */}
            <Grid item xs={12}>
              <TextField
                label="Description"
                fullWidth
                multiline
                rows={3}
                variant="outlined"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder={`Enter details about this ${formData.type.toLowerCase()}...`}
              />
            </Grid>
            
            {/* Optional File Attachment */}
            <Grid item xs={12}>
              <Box sx={{ p: 2, border: '1px dashed', borderColor: 'grey.300', borderRadius: 1, bgcolor: 'grey.50' }}>
                <Typography variant="body2" gutterBottom sx={{ fontWeight: 500 }}>Supporting Documents (Optional)</Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                  Attach any supporting files like signed contracts, receipts, or reference documents
                </Typography>
                <input
                  type="file"
                  onChange={(e) => setFormData({ ...formData, file: e.target.files[0] })}
                  style={{ width: '100%' }}
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xlsx,.xls"
                />
                {formData.file && (
                  <Typography variant="caption" color="success.main" sx={{ mt: 1, display: 'block' }}>
                    ✓ {formData.file.name} selected
                  </Typography>
                )}
              </Box>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 3 }}>
          <Button onClick={() => {
            setTemplateDialog(false);
            setProjectDialog(true);
          }} size="large">Back to Project</Button>
          <Button 
            onClick={handleSubmit} 
            variant="contained" 
            disabled={loading || !formData.title}
            size="large"
            sx={{ px: 4 }}
          >
            {loading ? 'Creating Document...' : `Create ${formData.type}`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Document Creation Dialog */}
      <DocumentCreation
        open={createDialog}
        onClose={() => setCreateDialog(false)}
        onSubmit={handleSubmit}
        documentType={selectedDocType}
        clients={clients}
      />

      {/* Document View Dialog */}
      <Dialog open={viewDialog} onClose={() => setViewDialog(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">{selectedDoc?.title}</Typography>
            <Chip 
              label={selectedDoc?.type} 
              color={getTypeColor(selectedDoc?.type)}
              size="small"
            />
          </Box>
        </DialogTitle>
        <DialogContent>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Description
              </Typography>
              <Typography variant="body1" gutterBottom>
                {selectedDoc?.description || 'No description provided'}
              </Typography>
            </Grid>
            <Grid item xs={12} sm={6}>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Created Date
              </Typography>
              <Typography variant="body1" gutterBottom>
                {selectedDoc && new Date(selectedDoc.created_at).toLocaleString()}
              </Typography>
            </Grid>
            
            {selectedDoc?.document_number && (
              <Grid item xs={12} sm={6}>
                <Typography variant="body2" color="text.secondary" gutterBottom>
                  Document Number
                </Typography>
                <Typography variant="body1" gutterBottom>
                  {selectedDoc.document_number}
                </Typography>
              </Grid>
            )}
            
            {selectedDoc?.client_name && (
              <Grid item xs={12} sm={6}>
                <Typography variant="body2" color="text.secondary" gutterBottom>
                  Client
                </Typography>
                <Typography variant="body1" gutterBottom>
                  {selectedDoc.client_name}
                </Typography>
              </Grid>
            )}
            
            {selectedDoc?.total_amount > 0 && (
              <Grid item xs={12} sm={6}>
                <Typography variant="body2" color="text.secondary" gutterBottom>
                  Total Amount
                </Typography>
                <Typography variant="h6" color="success.main" sx={{ fontWeight: 600 }}>
                  ${selectedDoc.total_amount}
                </Typography>
              </Grid>
            )}
            
            {/* Template Fields */}
            {selectedDoc?.template_fields && Object.keys(JSON.parse(selectedDoc.template_fields || '{}')).length > 0 && (
              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom sx={{ mt: 2 }}>
                  {selectedDoc.type} Details
                </Typography>
                <Grid container spacing={2}>
                  {Object.entries(JSON.parse(selectedDoc.template_fields || '{}')).map(([field, value]) => (
                    <Grid item xs={12} sm={6} key={field}>
                      <Typography variant="body2" color="text.secondary" gutterBottom>
                        {field.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                      </Typography>
                      <Typography variant="body1">
                        {value || 'Not specified'}
                      </Typography>
                    </Grid>
                  ))}
                </Grid>
              </Grid>
            )}
            
            <Grid item xs={12}>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Downloads
              </Typography>
              <Box display="flex" gap={2}>
                <Button
                  variant="contained"
                  startIcon={<PictureAsPdf />}
                  onClick={() => documentAPI.downloadPDF(selectedDoc.id)}
                  sx={{ bgcolor: 'error.main', '&:hover': { bgcolor: 'error.dark' } }}
                >
                  Download PDF
                </Button>
                
                {selectedDoc?.file_name && (
                  <Button
                    variant="outlined"
                    startIcon={<GetApp />}
                    onClick={() => documentAPI.downloadFile(selectedDoc.id, selectedDoc.file_name)}
                  >
                    Download File
                  </Button>
                )}
              </Box>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setViewDialog(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DocumentManagement;