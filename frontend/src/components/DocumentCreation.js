import React, { useState, useEffect } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, Button, Grid, Typography, Box, Chip,
  FormControl, InputLabel, Select, MenuItem, IconButton,
  Table, TableBody, TableCell, TableHead, TableRow,
  Card, CardContent, Divider
} from '@mui/material';
import { Add, Delete, Calculate } from '@mui/icons-material';

const DocumentCreation = ({ open, onClose, onSubmit, documentType, clients = [] }) => {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    client_id: '',
    category: 'Financial',
    tags: [],
    template_fields: {},
    items: []
  });

  const [newTag, setNewTag] = useState('');
  const [totals, setTotals] = useState({
    subtotal: 0,
    tax_amount: 0,
    total_amount: 0
  });

  const categories = ['Financial', 'Legal', 'Operations', 'General'];

  const templates = {
    'Quotation': {
      fields: {
        quotation_number: { label: 'Quotation Number', type: 'text', required: true },
        issue_date: { label: 'Issue Date', type: 'date' },
        valid_until: { label: 'Valid Until', type: 'date' },
        reference: { label: 'Reference', type: 'text' },
        terms: { label: 'Terms & Conditions', type: 'textarea' }
      }
    },
    'Invoice': {
      fields: {
        invoice_number: { label: 'Invoice Number', type: 'text', required: true },
        invoice_date: { label: 'Invoice Date', type: 'date' },
        due_date: { label: 'Due Date', type: 'date' },
        po_number: { label: 'PO Number', type: 'text' },
        payment_terms: { label: 'Payment Terms', type: 'textarea' }
      }
    },
    'Receipt': {
      fields: {
        receipt_number: { label: 'Receipt Number', type: 'text', required: true },
        receipt_date: { label: 'Receipt Date', type: 'date' },
        payment_method: { label: 'Payment Method', type: 'select', options: ['Cash', 'Cheque', 'Bank Transfer', 'Card'] },
        received_by: { label: 'Received By', type: 'text' }
      }
    },
    'L.P.O': {
      fields: {
        lpo_number: { label: 'LPO Number', type: 'text', required: true },
        order_date: { label: 'Order Date', type: 'date' },
        delivery_date: { label: 'Required Delivery Date', type: 'date' },
        supplier_name: { label: 'Supplier Name', type: 'text' }
      }
    },
    'Delivery Note': {
      fields: {
        delivery_number: { label: 'Delivery Note Number', type: 'text', required: true },
        delivery_date: { label: 'Delivery Date', type: 'date' },
        carrier: { label: 'Carrier/Driver', type: 'text' },
        received_by: { label: 'Received By', type: 'text' }
      }
    }
  };

  useEffect(() => {
    if (documentType && templates[documentType]) {
      setFormData(prev => ({
        ...prev,
        title: `${documentType} - ${new Date().toLocaleDateString()}`,
        template_fields: {}
      }));
    }
  }, [documentType]);

  useEffect(() => {
    calculateTotals();
  }, [formData.items]);

  const calculateTotals = () => {
    let subtotal = 0;
    let totalTax = 0;

    formData.items.forEach(item => {
      const quantity = parseFloat(item.quantity) || 0;
      const unitPrice = parseFloat(item.unit_price) || 0;
      const taxRate = parseFloat(item.tax_rate) || 0;
      const discountRate = parseFloat(item.discount_rate) || 0;

      const lineSubtotal = quantity * unitPrice;
      const discountAmount = lineSubtotal * (discountRate / 100);
      const afterDiscount = lineSubtotal - discountAmount;
      const taxAmount = afterDiscount * (taxRate / 100);

      subtotal += afterDiscount;
      totalTax += taxAmount;
    });

    setTotals({
      subtotal: subtotal.toFixed(2),
      tax_amount: totalTax.toFixed(2),
      total_amount: (subtotal + totalTax).toFixed(2)
    });
  };

  const addItem = () => {
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, {
        description: '',
        quantity: 1,
        unit_price: 0,
        tax_rate: 0,
        discount_rate: 0
      }]
    }));
  };

  const updateItem = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.map((item, i) => 
        i === index ? { ...item, [field]: value } : item
      )
    }));
  };

  const removeItem = (index) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index)
    }));
  };

  const addTag = () => {
    if (newTag && !formData.tags.includes(newTag)) {
      setFormData(prev => ({
        ...prev,
        tags: [...prev.tags, newTag]
      }));
      setNewTag('');
    }
  };

  const removeTag = (tagToRemove) => {
    setFormData(prev => ({
      ...prev,
      tags: prev.tags.filter(tag => tag !== tagToRemove)
    }));
  };

  const handleSubmit = () => {
    const submitData = {
      ...formData,
      type: documentType,
      items: JSON.stringify(formData.items),
      tags: JSON.stringify(formData.tags),
      template_fields: JSON.stringify(formData.template_fields)
    };
    onSubmit(submitData);
    handleClose();
  };

  const handleClose = () => {
    setFormData({
      title: '',
      description: '',
      client_id: '',
      category: 'Financial',
      tags: [],
      template_fields: {},
      items: []
    });
    setNewTag('');
    onClose();
  };

  const template = templates[documentType];

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="lg" fullWidth>
      <DialogTitle>
        <Typography variant="h5" sx={{ fontWeight: 600 }}>
          Create {documentType}
        </Typography>
      </DialogTitle>
      
      <DialogContent>
        <Grid container spacing={3}>
          {/* Basic Information */}
          <Grid item xs={12}>
            <Typography variant="h6" color="primary" gutterBottom>
              Document Information
            </Typography>
          </Grid>
          
          <Grid item xs={12} md={8}>
            <TextField
              label="Document Title"
              fullWidth
              value={formData.title}
              onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
              required
            />
          </Grid>
          
          <Grid item xs={12} md={4}>
            <FormControl fullWidth>
              <InputLabel>Category</InputLabel>
              <Select
                value={formData.category}
                onChange={(e) => setFormData(prev => ({ ...prev, category: e.target.value }))}
                label="Category"
              >
                {categories.map(cat => (
                  <MenuItem key={cat} value={cat}>{cat}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid item xs={12}>
            <FormControl fullWidth>
              <InputLabel>Client</InputLabel>
              <Select
                value={formData.client_id}
                onChange={(e) => setFormData(prev => ({ ...prev, client_id: e.target.value }))}
                label="Client"
              >
                <MenuItem value="">Walk-in Client</MenuItem>
                {clients.map(client => (
                  <MenuItem key={client.id} value={client.id}>
                    {client.name} - {client.email}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          {/* Template Fields */}
          {template && (
            <>
              <Grid item xs={12}>
                <Typography variant="h6" color="primary" gutterBottom>
                  {documentType} Details
                </Typography>
              </Grid>
              
              {Object.entries(template.fields).map(([fieldKey, fieldConfig]) => (
                <Grid item xs={12} md={fieldConfig.type === 'textarea' ? 12 : 6} key={fieldKey}>
                  {fieldConfig.type === 'select' ? (
                    <FormControl fullWidth>
                      <InputLabel>{fieldConfig.label}</InputLabel>
                      <Select
                        value={formData.template_fields[fieldKey] || ''}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          template_fields: {
                            ...prev.template_fields,
                            [fieldKey]: e.target.value
                          }
                        }))}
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
                      multiline={fieldConfig.type === 'textarea'}
                      rows={fieldConfig.type === 'textarea' ? 3 : 1}
                      type={fieldConfig.type === 'date' ? 'date' : 'text'}
                      value={formData.template_fields[fieldKey] || ''}
                      onChange={(e) => setFormData(prev => ({
                        ...prev,
                        template_fields: {
                          ...prev.template_fields,
                          [fieldKey]: e.target.value
                        }
                      }))}
                      InputLabelProps={fieldConfig.type === 'date' ? { shrink: true } : {}}
                      required={fieldConfig.required}
                    />
                  )}
                </Grid>
              ))}
            </>
          )}

          {/* Line Items */}
          <Grid item xs={12}>
            <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
              <Typography variant="h6" color="primary">
                Line Items
              </Typography>
              <Button
                startIcon={<Add />}
                onClick={addItem}
                variant="outlined"
                size="small"
              >
                Add Item
              </Button>
            </Box>
            
            {formData.items.length > 0 && (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Description</TableCell>
                    <TableCell width="80px">Qty</TableCell>
                    <TableCell width="100px">Unit Price</TableCell>
                    <TableCell width="80px">Tax %</TableCell>
                    <TableCell width="80px">Disc %</TableCell>
                    <TableCell width="100px">Total</TableCell>
                    <TableCell width="50px"></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {formData.items.map((item, index) => {
                    const quantity = parseFloat(item.quantity) || 0;
                    const unitPrice = parseFloat(item.unit_price) || 0;
                    const taxRate = parseFloat(item.tax_rate) || 0;
                    const discountRate = parseFloat(item.discount_rate) || 0;
                    
                    const lineSubtotal = quantity * unitPrice;
                    const discountAmount = lineSubtotal * (discountRate / 100);
                    const afterDiscount = lineSubtotal - discountAmount;
                    const taxAmount = afterDiscount * (taxRate / 100);
                    const lineTotal = afterDiscount + taxAmount;
                    
                    return (
                      <TableRow key={index}>
                        <TableCell>
                          <TextField
                            size="small"
                            fullWidth
                            value={item.description}
                            onChange={(e) => updateItem(index, 'description', e.target.value)}
                            placeholder="Item description"
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            value={item.quantity}
                            onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            value={item.unit_price}
                            onChange={(e) => updateItem(index, 'unit_price', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            value={item.tax_rate}
                            onChange={(e) => updateItem(index, 'tax_rate', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            value={item.discount_rate}
                            onChange={(e) => updateItem(index, 'discount_rate', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            ${lineTotal.toFixed(2)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => removeItem(index)}
                          >
                            <Delete />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            
            {formData.items.length === 0 && (
              <Card sx={{ p: 3, textAlign: 'center', bgcolor: 'grey.50' }}>
                <Typography color="text.secondary">
                  No items added yet. Click "Add Item" to start.
                </Typography>
              </Card>
            )}
          </Grid>

          {/* Totals */}
          {formData.items.length > 0 && (
            <Grid item xs={12}>
              <Card sx={{ bgcolor: 'primary.50', border: '1px solid', borderColor: 'primary.200' }}>
                <CardContent>
                  <Grid container spacing={2}>
                    <Grid item xs={12} md={8}>
                      <TextField
                        label="Description"
                        fullWidth
                        multiline
                        rows={3}
                        value={formData.description}
                        onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                        placeholder="Additional notes or description..."
                      />
                    </Grid>
                    <Grid item xs={12} md={4}>
                      <Box>
                        <Box display="flex" justifyContent="space-between" mb={1}>
                          <Typography>Subtotal:</Typography>
                          <Typography sx={{ fontWeight: 600 }}>${totals.subtotal}</Typography>
                        </Box>
                        <Box display="flex" justifyContent="space-between" mb={1}>
                          <Typography>Tax:</Typography>
                          <Typography sx={{ fontWeight: 600 }}>${totals.tax_amount}</Typography>
                        </Box>
                        <Divider sx={{ my: 1 }} />
                        <Box display="flex" justifyContent="space-between">
                          <Typography variant="h6">Total:</Typography>
                          <Typography variant="h6" color="primary" sx={{ fontWeight: 700 }}>
                            ${totals.total_amount}
                          </Typography>
                        </Box>
                      </Box>
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </Grid>
          )}

          {/* Tags */}
          <Grid item xs={12}>
            <Typography variant="body2" gutterBottom>Tags</Typography>
            <Box display="flex" gap={1} flexWrap="wrap" mb={2}>
              {formData.tags.map(tag => (
                <Chip
                  key={tag}
                  label={tag}
                  onDelete={() => removeTag(tag)}
                  size="small"
                  color="primary"
                  variant="outlined"
                />
              ))}
            </Box>
            <Box display="flex" gap={1}>
              <TextField
                size="small"
                placeholder="Add tag"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && addTag()}
              />
              <Button size="small" onClick={addTag}>Add</Button>
            </Box>
          </Grid>
        </Grid>
      </DialogContent>
      
      <DialogActions sx={{ p: 3 }}>
        <Button onClick={handleClose} size="large">
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          variant="contained"
          size="large"
          disabled={!formData.title}
          sx={{ px: 4 }}
        >
          Create {documentType}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default DocumentCreation;