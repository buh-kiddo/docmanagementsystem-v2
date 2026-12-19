import React from 'react';
import {
  Box, Button, IconButton, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography
} from '@mui/material';
import { Add, Delete } from '@mui/icons-material';
import { formatMoney } from '../../utils/format';
import { lineTotal } from '../../utils/totals';

export const newLineItem = () => ({ description: '', quantity: 1, unit_price: '', tax_rate: 16, discount_rate: 0 });

const numberInput = { inputProps: { min: 0, step: 'any' }, size: 'small', type: 'number' };

/** Editable list of line items. Without pricing (delivery notes) only description and quantity are shown. */
export default function LineItemsEditor({ items, onChange, pricing, currency }) {
  const update = (index, key, value) =>
    onChange(items.map((item, i) => (i === index ? { ...item, [key]: value } : item)));
  const remove = (index) => onChange(items.filter((_, i) => i !== index));
  const add = () => onChange([...items, newLineItem()]);

  return (
    <Box>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Description</TableCell>
            <TableCell width={90}>Qty</TableCell>
            {pricing && (
              <>
                <TableCell width={130}>Unit price</TableCell>
                <TableCell width={85}>Disc. %</TableCell>
                <TableCell width={85}>VAT %</TableCell>
                <TableCell width={140} align="right">Amount</TableCell>
              </>
            )}
            <TableCell width={48} />
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item, index) => (
            // Unsaved rows have no id, so the position is their identity while editing.
            <TableRow key={index}>
              <TableCell>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="Item description"
                  value={item.description}
                  onChange={(e) => update(index, 'description', e.target.value)}
                />
              </TableCell>
              <TableCell>
                <TextField {...numberInput} value={item.quantity} onChange={(e) => update(index, 'quantity', e.target.value)} />
              </TableCell>
              {pricing && (
                <>
                  <TableCell>
                    <TextField {...numberInput} value={item.unit_price} onChange={(e) => update(index, 'unit_price', e.target.value)} />
                  </TableCell>
                  <TableCell>
                    <TextField {...numberInput} value={item.discount_rate} onChange={(e) => update(index, 'discount_rate', e.target.value)} />
                  </TableCell>
                  <TableCell>
                    <TextField {...numberInput} value={item.tax_rate} onChange={(e) => update(index, 'tax_rate', e.target.value)} />
                  </TableCell>
                  <TableCell align="right">
                    <Typography variant="body2" fontWeight={600} noWrap>{formatMoney(lineTotal(item), currency)}</Typography>
                  </TableCell>
                </>
              )}
              <TableCell>
                <IconButton size="small" color="error" onClick={() => remove(index)} aria-label="Remove line">
                  <Delete fontSize="small" />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Button startIcon={<Add />} onClick={add} sx={{ mt: 1 }}>Add line</Button>
    </Box>
  );
}
