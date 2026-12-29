import { useEffect, useState } from 'react';
import { getFundAccounts, type FundAccounts } from '../api/funds.api';
import { usePermissions } from '../context/PermissionsContext';

const NONE: FundAccounts = { accounts: [], users: [], manage: false };

/** The accounts this user may pay from, read afresh each time a form opens so the balance is current. */
export function useMyFundAccounts(open: boolean): FundAccounts {
  const { hasPermission } = usePermissions();
  const allowed = hasPermission('funds', 'canCreate');
  const [mine, setMine] = useState(NONE);
  useEffect(() => {
    // the form still works without them: they are simply not offered
    if (open && allowed) getFundAccounts().then(setMine).catch(() => setMine(NONE));
  }, [open, allowed]);
  return mine;
}
