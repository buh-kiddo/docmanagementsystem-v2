import React from 'react';
import {
  Box, Button, Card, CardActions, CardContent, Checkbox, Chip, IconButton, Tooltip, Typography
} from '@mui/material';
import { AttachFile, ChatBubbleOutline, Delete, Favorite, FavoriteBorder, PictureAsPdf, Person } from '@mui/icons-material';
import { formatDate, formatMoney } from '../../utils/format';
import { PAYMENT_COLORS, WORKFLOW_LABELS, workflowColor } from './DocumentDetailsDialog';

export default function DocumentCard({
  doc, pricing, selected, canDelete, onSelect, onOpen, onPdf, onFavorite, onDelete
}) {
  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardContent sx={{ flexGrow: 1, pb: 1 }}>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" gap={1}>
          <Box minWidth={0}>
            <Typography variant="caption" color="text.secondary">{doc.document_number}</Typography>
            <Typography variant="subtitle1" fontWeight={600} noWrap title={doc.title}>{doc.title}</Typography>
          </Box>
          <Checkbox size="small" checked={selected} onChange={() => onSelect(doc.id)} inputProps={{ 'aria-label': 'Select' }} />
        </Box>

        <Box display="flex" gap={0.5} flexWrap="wrap" my={1}>
          <Chip size="small" label={doc.type} variant="outlined" />
          <Chip size="small" label={WORKFLOW_LABELS[doc.workflow] || doc.workflow} color={workflowColor(doc.workflow)} />
          {doc.payment && (
            <Chip size="small" variant="outlined" label={doc.payment.status} color={PAYMENT_COLORS[doc.payment.status]} />
          )}
        </Box>

        <Box display="flex" alignItems="center" gap={0.5} color="text.secondary">
          <Person fontSize="small" />
          <Typography variant="body2" noWrap>{doc.client_name || 'Walk-in customer'}</Typography>
        </Box>

        {pricing && (
          <Typography variant="h6" color="primary.dark" sx={{ mt: 1 }}>
            {formatMoney(doc.total_amount, doc.currency)}
          </Typography>
        )}

        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          {formatDate(doc.createdAt)} · {doc.createdBy}
        </Typography>
      </CardContent>

      <CardActions sx={{ justifyContent: 'space-between', px: 2, pb: 2 }}>
        <Box display="flex" gap={1}>
          <Button size="small" variant="contained" onClick={() => onOpen(doc)}>Open</Button>
          <Button size="small" startIcon={<PictureAsPdf />} onClick={() => onPdf(doc)}>PDF</Button>
        </Box>
        <Box display="flex" alignItems="center">
          {doc.file_name && (
            <Tooltip title={doc.file_name}><AttachFile fontSize="small" color="action" /></Tooltip>
          )}
          {doc.comments.length > 0 && (
            <Tooltip title={`${doc.comments.length} comment(s)`}>
              <Box display="flex" alignItems="center" color="text.secondary" mx={0.5}>
                <ChatBubbleOutline fontSize="small" />
                <Typography variant="caption" ml={0.25}>{doc.comments.length}</Typography>
              </Box>
            </Tooltip>
          )}
          <Tooltip title={doc.isFavorite ? 'Remove from favourites' : 'Add to favourites'}>
            <IconButton size="small" onClick={() => onFavorite(doc)} color={doc.isFavorite ? 'error' : 'default'}>
              {doc.isFavorite ? <Favorite fontSize="small" /> : <FavoriteBorder fontSize="small" />}
            </IconButton>
          </Tooltip>
          {canDelete && (
            <Tooltip title="Delete">
              <IconButton size="small" onClick={() => onDelete(doc)}><Delete fontSize="small" /></IconButton>
            </Tooltip>
          )}
        </Box>
      </CardActions>
    </Card>
  );
}
