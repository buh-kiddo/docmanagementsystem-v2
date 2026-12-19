const { v4: uuidv4 } = require('uuid');
const { get, all, run, withTransaction } = require('../db');
const { badRequest, forbidden } = require('../lib/http');
const { notify, companyManagers } = require('../lib/notifications');
const { placeholders } = require('../lib/values');

/** Used when a company has not set up a workflow for the document type. */
const DEFAULT_STEPS = [{ position: 1, name: 'Manager approval', approver_role: 'manager', approver_user_id: null }];

/** The workflow with the highest threshold that the amount reaches, if any. */
async function workflowFor(companyId, documentType, amount) {
  const workflow = await get(
    `SELECT * FROM approval_workflows
     WHERE company_id = ? AND document_type = ? AND active = 1 AND min_amount <= ?
     ORDER BY min_amount DESC LIMIT 1`,
    [companyId, documentType, Number(amount) || 0]
  );
  if (!workflow) return null;
  const steps = await all('SELECT * FROM approval_workflow_steps WHERE workflow_id = ? ORDER BY position', [workflow.id]);
  return { ...workflow, steps };
}

/** Steps of the latest approval run for each document. */
async function latestRuns(documentIds) {
  if (documentIds.length === 0) return {};
  const rows = await all(
    `SELECT s.*, actor.username AS acted_by_name, approver.username AS approver_name
     FROM document_approval_steps s
     LEFT JOIN users actor ON s.acted_by = actor.id
     LEFT JOIN users approver ON s.approver_user_id = approver.id
     WHERE s.document_id IN (${placeholders(documentIds)})
     ORDER BY s.rowid`,
    documentIds
  );
  const runs = {};
  for (const row of rows) {
    const current = runs[row.document_id];
    if (!current || current.runId !== row.run_id) {
      // Rows are ordered by time, so a new run id replaces the older run.
      runs[row.document_id] = { runId: row.run_id, steps: [row] };
    } else {
      current.steps.push(row);
    }
  }
  return runs;
}

const canAct = (step, user) =>
  step.status === 'pending' && (step.approver_user_id ? step.approver_user_id === user.id : user.role === step.approver_role);

async function approversOf(step, companyId) {
  return step.approver_user_id ? [step.approver_user_id] : companyManagers(companyId);
}

async function submitForApproval(doc, user) {
  if (!['draft', 'rejected'].includes(doc.workflow)) {
    throw badRequest(`Only draft or rejected documents can be sent for approval (this one is ${doc.workflow})`);
  }

  const workflow = await workflowFor(doc.company_id, doc.type, doc.total_amount);
  const steps = workflow?.steps.length ? workflow.steps : DEFAULT_STEPS;
  const runId = uuidv4();

  await withTransaction(async () => {
    await run("UPDATE document_approval_steps SET status = 'cancelled' WHERE document_id = ? AND status IN ('pending', 'waiting')", [doc.id]);
    for (const [index, step] of steps.entries()) {
      await run(
        `INSERT INTO document_approval_steps (id, document_id, run_id, position, name, approver_role, approver_user_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), doc.id, runId, index + 1, step.name, step.approver_role, step.approver_user_id, index === 0 ? 'pending' : 'waiting']
      );
    }
    await run("UPDATE documents SET workflow = 'pending', updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [user.id, doc.id]);
  });

  await notify(await approversOf(steps[0], doc.company_id), {
    type: 'approval_request',
    message: `${doc.document_number} "${doc.title}" needs your approval (${steps[0].name})`,
    documentId: doc.id,
    actorId: user.id
  });
}

async function currentStep(docId) {
  return get("SELECT * FROM document_approval_steps WHERE document_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1", [docId]);
}

async function decide(doc, user, decision, comment) {
  const step = await currentStep(doc.id);
  if (!step || doc.workflow !== 'pending') throw badRequest('This document is not waiting for approval');
  if (!canAct(step, user)) throw forbidden(`Waiting for ${step.name}; you are not an approver for this step`);
  if (decision === 'rejected' && !comment) throw badRequest('Say why the document is rejected');

  let finished = decision === 'rejected';
  let nextStep = null;

  await withTransaction(async () => {
    await run(
      'UPDATE document_approval_steps SET status = ?, acted_by = ?, acted_at = CURRENT_TIMESTAMP, comment = ? WHERE id = ?',
      [decision, user.id, comment || null, step.id]
    );

    if (decision === 'rejected') {
      await run("UPDATE document_approval_steps SET status = 'cancelled' WHERE run_id = ? AND status = 'waiting'", [step.run_id]);
    } else {
      nextStep = await get(
        "SELECT * FROM document_approval_steps WHERE run_id = ? AND status = 'waiting' ORDER BY position LIMIT 1",
        [step.run_id]
      );
      if (nextStep) await run("UPDATE document_approval_steps SET status = 'pending' WHERE id = ?", [nextStep.id]);
      finished = !nextStep;
    }

    if (finished) {
      await run('UPDATE documents SET workflow = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [decision, user.id, doc.id]);
    }
  });

  if (nextStep) {
    await notify(await approversOf(nextStep, doc.company_id), {
      type: 'approval_request',
      message: `${doc.document_number} "${doc.title}" needs your approval (${nextStep.name})`,
      documentId: doc.id,
      actorId: user.id
    });
  }
  if (finished) {
    await notify([doc.created_by], {
      type: `document_${decision}`,
      message: `${doc.document_number} was ${decision} by ${user.username}${comment ? `: ${comment}` : ''}`,
      documentId: doc.id,
      actorId: user.id
    });
  }
}

/** Ends an open approval run, e.g. when a manager moves the document back to draft. */
const cancelOpenRun = (docId) =>
  run("UPDATE document_approval_steps SET status = 'cancelled' WHERE document_id = ? AND status IN ('pending', 'waiting')", [docId]);

/** Documents in the company where the user can act on the current step. */
async function awaitingUser(user) {
  const steps = await all(
    `SELECT s.document_id, s.approver_role, s.approver_user_id, s.status FROM document_approval_steps s
     JOIN documents d ON d.id = s.document_id
     WHERE d.company_id = ? AND d.workflow = 'pending' AND s.status = 'pending'`,
    [user.companyId]
  );
  return steps.filter((s) => canAct(s, user)).map((s) => s.document_id);
}

module.exports = { workflowFor, latestRuns, submitForApproval, decide, cancelOpenRun, awaitingUser, canAct };
