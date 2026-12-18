import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Typography,
  Box,
  Chip,
  IconButton
} from '@mui/material';
import { Add, Delete } from '@mui/icons-material';
import { companyAPI } from '../utils/auth';

const CompanySettings = ({ open, onClose, company, onUpdate }) => {
  const [settings, setSettings] = useState({
    maxUsers: 50,
    maxDocuments: 1000,
    allowedFileTypes: ['.pdf', '.doc', '.docx', '.jpg', '.png'],
    documentTypes: ['Quotation', 'L.P.O', 'Invoice', 'Receipt', 'Delivery Note']
  });
  const [newDocType, setNewDocType] = useState('');
  const [newFileType, setNewFileType] = useState('');

  useEffect(() => {
    if (company?.settings) {
      setSettings({
        maxUsers: company.settings.maxUsers || 50,
        maxDocuments: company.settings.maxDocuments || 1000,
        allowedFileTypes: company.settings.allowedFileTypes || ['.pdf', '.doc', '.docx', '.jpg', '.png'],
        documentTypes: company.documentTypes || ['Quotation', 'L.P.O', 'Invoice', 'Receipt', 'Delivery Note']
      });
    }
  }, [company]);

  const handleSave = async () => {
    try {
      const formData = new FormData();
      formData.append('name', company.name);
      formData.append('address', company.address);
      formData.append('phone', company.phone);
      formData.append('email', company.email);
      formData.append('settings', JSON.stringify({
        maxUsers: settings.maxUsers,
        maxDocuments: settings.maxDocuments,
        allowedFileTypes: settings.allowedFileTypes
      }));
      formData.append('documentTypes', JSON.stringify(settings.documentTypes));
      
      await companyAPI.update(company.id, formData);
      onUpdate();
      onClose();
    } catch (error) {
      console.error('Failed to update company settings');
    }
  };

  const addDocumentType = () => {
    if (newDocType && !settings.documentTypes.includes(newDocType)) {
      setSettings({
        ...settings,
        documentTypes: [...settings.documentTypes, newDocType]
      });
      setNewDocType('');
    }
  };

  const removeDocumentType = (type) => {
    setSettings({
      ...settings,
      documentTypes: settings.documentTypes.filter(t => t !== type)
    });
  };

  const addFileType = () => {
    if (newFileType && !settings.allowedFileTypes.includes(newFileType)) {
      setSettings({
        ...settings,
        allowedFileTypes: [...settings.allowedFileTypes, newFileType]
      });
      setNewFileType('');
    }
  };

  const removeFileType = (type) => {
    setSettings({
      ...settings,
      allowedFileTypes: settings.allowedFileTypes.filter(t => t !== type)
    });
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Company Settings - {company?.name}</DialogTitle>
      <DialogContent>
        <Box sx={{ mb: 3 }}>
          <Typography variant="h6" gutterBottom>Limits</Typography>
          <TextField
            label="Max Users"
            type="number"
            value={settings.maxUsers}
            onChange={(e) => setSettings({ ...settings, maxUsers: parseInt(e.target.value) })}
            sx={{ mr: 2, mb: 2 }}
          />
          <TextField
            label="Max Documents"
            type="number"
            value={settings.maxDocuments}
            onChange={(e) => setSettings({ ...settings, maxDocuments: parseInt(e.target.value) })}
            sx={{ mb: 2 }}
          />
        </Box>

        <Box sx={{ mb: 3 }}>
          <Typography variant="h6" gutterBottom>Document Types</Typography>
          <Box sx={{ mb: 2 }}>
            {settings.documentTypes.map((type) => (
              <Chip
                key={type}
                label={type}
                onDelete={() => removeDocumentType(type)}
                sx={{ mr: 1, mb: 1 }}
              />
            ))}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <TextField
              size="small"
              label="New Document Type"
              value={newDocType}
              onChange={(e) => setNewDocType(e.target.value)}
              sx={{ mr: 1 }}
            />
            <IconButton onClick={addDocumentType}>
              <Add />
            </IconButton>
          </Box>
        </Box>

        <Box>
          <Typography variant="h6" gutterBottom>Allowed File Types</Typography>
          <Box sx={{ mb: 2 }}>
            {settings.allowedFileTypes.map((type) => (
              <Chip
                key={type}
                label={type}
                onDelete={() => removeFileType(type)}
                sx={{ mr: 1, mb: 1 }}
              />
            ))}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <TextField
              size="small"
              label="New File Type (e.g., .xlsx)"
              value={newFileType}
              onChange={(e) => setNewFileType(e.target.value)}
              sx={{ mr: 1 }}
            />
            <IconButton onClick={addFileType}>
              <Add />
            </IconButton>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} variant="contained">Save Settings</Button>
      </DialogActions>
    </Dialog>
  );
};

export default CompanySettings;