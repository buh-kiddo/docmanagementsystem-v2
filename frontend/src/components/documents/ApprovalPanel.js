import React, { useState } from 'react';
import {
  Box, Button, Chip, Step, StepContent, StepLabel, Stepper, TextField, Typography
} from '@mui/material';
import { formatDateTime } from '../../utils/format';

const STEP_COLORS = { approved: 'success', rejected: 'error', pending: 'warning' };

const approverLabel = (step) => step.approverName || (step.approverRole === 'manager' ? 'Any manager' : '');

/** Whether the user may act on the step that is currently waiting. */
export const canActOnStep = (step, user) =>
  step?.status === 'pending' && (step.approverUserId ? step.approverUserId === user.id : user.role === step.approverRole);

/**
 * Shows the approval steps and the action the user can take:
 * send for approval (draft or rejected), or approve / reject the current step.
 */
export default function ApprovalPanel({ doc, user, busy, onSubmit, onApprove, onReject }) {
  const [comment, setComment] = useState('');
  const steps = doc.approval || [];
  const current = steps.find((s) => s.status === 'pending');
  const canSubmit = ['draft', 'rejected'].includes(doc.workflow);
  const canDecide = doc.workflow === 'pending' && canActOnStep(current, user);

  const decide = async (action) => {
    await action(comment.trim());
    setComment('');
  };

  return (
    <Box>
      {steps.length > 0 ? (
        <Stepper orientation="vertical" activeStep={steps.findIndex((s) => s.status === 'pending')}>
          {steps.map((step) => (
            <Step key={step.id} completed={step.status === 'approved'} expanded>
              <StepLabel error={step.status === 'rejected'}>
                <Box display="flex" alignItems="center" gap={1} flexWrap="wrap">
                  <Typography fontWeight={500}>{step.name}</Typography>
                  <Chip size="small" label={step.status} color={STEP_COLORS[step.status] || 'default'} variant="outlined" />
                </Box>
              </StepLabel>
              <StepContent>
                <Typography variant="body2" color="text.secondary">
                  {step.actedBy
                    ? `${step.actedBy} · ${formatDateTime(step.actedAt)}`
                    : `Approver: ${approverLabel(step)}`}
                </Typography>
                {step.comment && <Typography variant="body2">“{step.comment}”</Typography>}
              </StepContent>
            </Step>
          ))}
        </Stepper>
      ) : (
        <Typography color="text.secondary">Not sent for approval yet.</Typography>
      )}

      {canSubmit && (
        <Button variant="contained" sx={{ mt: 2 }} disabled={busy} onClick={onSubmit}>
          {doc.workflow === 'rejected' ? 'Send for approval again' : 'Send for approval'}
        </Button>
      )}

      {canDecide && (
        <Box mt={2}>
          <TextField
            fullWidth
            size="small"
            multiline
            minRows={2}
            label="Comment"
            helperText="Required when rejecting"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Box display="flex" gap={1} mt={1}>
            <Button variant="contained" color="success" disabled={busy} onClick={() => decide(onApprove)}>Approve</Button>
            <Button variant="outlined" color="error" disabled={busy || !comment.trim()} onClick={() => decide(onReject)}>Reject</Button>
          </Box>
        </Box>
      )}

      {doc.workflow === 'pending' && !canDecide && current && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Waiting for {current.name.toLowerCase()} ({approverLabel(current)}).
        </Typography>
      )}
    </Box>
  );
}
