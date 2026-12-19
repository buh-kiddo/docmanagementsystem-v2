import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Grid, Link, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography
} from '@mui/material';
import { Download } from '@mui/icons-material';
import { errorMessage, reportAPI } from '../../utils/api';
import { formatDate, formatMoney } from '../../utils/format';

const todayIso = () => new Date().toISOString().slice(0, 10);
const startOfYear = () => `${todayIso().slice(0, 4)}-01-01`;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(2, 4)}`;

function downloadCsv(report) {
  const rows = [
    ['Month', 'Invoiced', 'Received'],
    ...report.monthly.map((m) => [m.month, m.invoiced, m.received]),
    [],
    ['Client', 'Invoices', 'Invoiced', 'Balance'],
    ...report.topClients.map((c) => [c.client, c.invoices, c.invoiced, c.balance]),
    [],
    ['Overdue invoice', 'Client', 'Due date', 'Total', 'Balance'],
    ...report.overdue.map((o) => [o.documentNumber, o.client, o.dueDate, o.total, o.balance])
  ];
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `report-${report.from}-to-${report.to}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function Kpi({ label, value, color }) {
  return (
    <Card>
      <CardContent>
        <Typography variant="body2" color="text.secondary">{label}</Typography>
        <Typography variant="h5" fontWeight={700} color={color}>{value}</Typography>
      </CardContent>
    </Card>
  );
}

/** Invoiced and received per month as paired horizontal bars. */
function MonthlyBars({ monthly, currency }) {
  const max = Math.max(1, ...monthly.flatMap((m) => [m.invoiced, m.received]));
  return (
    <Box>
      <Box display="flex" gap={2} mb={1}>
        <Box display="flex" alignItems="center" gap={0.5}><Box width={12} height={12} bgcolor="primary.main" borderRadius={0.5} /><Typography variant="caption">Invoiced</Typography></Box>
        <Box display="flex" alignItems="center" gap={0.5}><Box width={12} height={12} bgcolor="success.main" borderRadius={0.5} /><Typography variant="caption">Received</Typography></Box>
      </Box>
      {monthly.map((m) => (
        <Box key={m.month} display="flex" alignItems="center" gap={1} mb={1}>
          <Typography variant="body2" sx={{ width: 56, flexShrink: 0 }}>{monthLabel(m.month)}</Typography>
          <Box flex={1}>
            <Box title={formatMoney(m.invoiced, currency)} height={10} bgcolor="primary.main" borderRadius={0.5}
              width={`${(m.invoiced / max) * 100}%`} mb={0.5} minWidth={m.invoiced ? 2 : 0} />
            <Box title={formatMoney(m.received, currency)} height={10} bgcolor="success.main" borderRadius={0.5}
              width={`${(m.received / max) * 100}%`} minWidth={m.received ? 2 : 0} />
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ width: 120, textAlign: 'right', flexShrink: 0 }}>
            {formatMoney(m.invoiced, currency)}
          </Typography>
        </Box>
      ))}
      {monthly.length === 0 && <Typography color="text.secondary">No documents in this period.</Typography>}
    </Box>
  );
}

export default function ReportsPage({ onOpenDocument }) {
  const [range, setRange] = useState({ from: startOfYear(), to: todayIso() });
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setReport(await reportAPI.getSummary(range.from, range.to));
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Could not load the report'));
    }
  }, [range]);

  useEffect(() => { load(); }, [load]);

  const money = (value) => formatMoney(value, report?.currency);

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3} gap={2} flexWrap="wrap">
        <Box>
          <Typography variant="h4">Reports</Typography>
          <Typography color="text.secondary">Sales and payments for the period</Typography>
        </Box>
        <Box display="flex" gap={1} alignItems="center" flexWrap="wrap">
          <TextField type="date" size="small" label="From" InputLabelProps={{ shrink: true }} value={range.from}
            onChange={(e) => setRange({ ...range, from: e.target.value })} />
          <TextField type="date" size="small" label="To" InputLabelProps={{ shrink: true }} value={range.to}
            onChange={(e) => setRange({ ...range, to: e.target.value })} />
          <Button startIcon={<Download />} disabled={!report} onClick={() => downloadCsv(report)}>CSV</Button>
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {report && (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={6} md={3}><Kpi label="Invoiced" value={money(report.totals.invoiced)} color="primary.main" /></Grid>
            <Grid item xs={6} md={3}><Kpi label="Received" value={money(report.totals.received)} color="success.main" /></Grid>
            <Grid item xs={6} md={3}><Kpi label="Outstanding" value={money(report.totals.outstanding)} color="warning.dark" /></Grid>
            <Grid item xs={6} md={3}><Kpi label="Documents" value={report.totals.documents} /></Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid item xs={12} md={7}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="h6" gutterBottom>By month</Typography>
                  <MonthlyBars monthly={report.monthly} currency={report.currency} />
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={5}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="h6" gutterBottom>Documents</Typography>
                  {Object.entries(report.byType).map(([type, count]) => (
                    <Box key={type} display="flex" justifyContent="space-between" py={0.5}>
                      <Typography>{type}</Typography><Typography fontWeight={600}>{count}</Typography>
                    </Box>
                  ))}
                  {Object.keys(report.byType).length === 0 && <Typography color="text.secondary">None</Typography>}
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card>
                <CardContent>
                  <Typography variant="h6" gutterBottom>Top clients</Typography>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow><TableCell>Client</TableCell><TableCell align="right">Invoiced</TableCell><TableCell align="right">Balance</TableCell></TableRow>
                      </TableHead>
                      <TableBody>
                        {report.topClients.map((c) => (
                          <TableRow key={c.client}>
                            <TableCell>{c.client}</TableCell>
                            <TableCell align="right">{money(c.invoiced)}</TableCell>
                            <TableCell align="right">{money(c.balance)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  {report.topClients.length === 0 && <Typography color="text.secondary">No invoices in this period.</Typography>}
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card>
                <CardContent>
                  <Typography variant="h6" gutterBottom>Overdue invoices</Typography>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow><TableCell>Invoice</TableCell><TableCell>Due</TableCell><TableCell align="right">Balance</TableCell></TableRow>
                      </TableHead>
                      <TableBody>
                        {report.overdue.map((o) => (
                          <TableRow key={o.id}>
                            <TableCell>
                              <Link component="button" variant="body2" onClick={() => onOpenDocument(o.id)}>{o.documentNumber}</Link>
                              <Typography variant="caption" display="block" color="text.secondary">{o.client}</Typography>
                            </TableCell>
                            <TableCell>{formatDate(o.dueDate)}</TableCell>
                            <TableCell align="right">{money(o.balance)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  {report.overdue.length === 0 && <Typography color="text.secondary">Nothing overdue.</Typography>}
                </CardContent>
              </Card>
            </Grid>
          </Grid>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 2 }}>
            Receipts count towards an invoice when their “Payment for invoice no.” matches the invoice number.
          </Typography>
        </>
      )}
    </Box>
  );
}
