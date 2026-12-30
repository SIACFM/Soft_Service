// Codes must match the permissions seed exactly.
const PERMISSION_CODES = Object.freeze({
  DASHBOARD_PAGE: 'page.dashboard',
  HISTORY_PAGE: 'page.history',
  CAS_PAGE: 'page.cas',
  AUDIT_PAGE: 'page.audit',
  SUBMIT_AUDIT: 'action.submit_audit',
  SUBMIT_CA: 'action.submit_ca',
  EDIT_CA_STATUS: 'action.edit_ca_status',
});

module.exports = { PERMISSION_CODES };