'use client';

import { newInvoiceId } from '@/lib/invoice-id';
import { useState, useEffect, useMemo } from 'react';
import { useForm, SubmitHandler } from 'react-hook-form';
import { useWallet } from '@/context/WalletContext';
import BrowserInvoicePDF from './BrowserInvoicePDF';
import { Invoice } from '@/types';
import { api } from '@/lib/data-client';
import { useToast } from '@/components/ui/Toast';
import { isDemoWallet } from '@/lib/demo';
import { fmtUsd, fmtApprox, shortAddress } from '@/lib/format-display';
import CopyButton from '@/components/ui/CopyButton';
import {
  MIN_INVOICE_USD,
  validateInvoiceAmount,
  MIN_MINT_USD,
  PLATFORM_FEE_RATE,
  PLATFORM_FEE_PERCENT_LABEL,
  calcPlatformFee,
} from '@/lib/constants';

interface InvoiceFormData {
  invoiceName: string;
  to: string;
  description: string;
  amount: number;
  total: number;
  xrpAmount: number;
  receiver: string;
  dueDate: string;
}

interface Client {
  id: string;
  name: string;
  email?: string;
  address?: string;
  city_state?: string;
}

interface Props {
  onSuccess?: (data: Invoice) => void;
}

export default function InvoiceForm({ onSuccess }: Props = {}) {
  const { wallet } = useWallet();
  const { success, error, warning, info } = useToast();
  const [loading, setLoading] = useState(false);
  const [mintStatus, setMintStatus] = useState<string | null>(null);
  // TODO(review 2026-10-07): fixed placeholder XRP/USD rate. XRP invoices should use a live,
  // time-stamped rate from a named price source. See docs/REVIEW-NOTES-2026-10-07.md.
  const [xrpRate] = useState(2.45);
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newClientAddress, setNewClientAddress] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const demo = isDemoWallet(wallet?.address);

  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } = useForm<InvoiceFormData>({
    defaultValues: {
      invoiceName: '',
      to: '',
      description: '',
      amount: 0,
      total: 0,
      xrpAmount: 0,
      // TODO(review 2026-10-07): the form has no payout-address input, so this env default
      // (empty when unset) is what gets saved. Default to the creator's connected wallet
      // with an editable, validated field.
      // Client payments go to the issuer's own wallet; no platform/env default.
      receiver: '',
      dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    }
  });

  const watchedAmount = watch('amount');
  const watchedXrp = watch('xrpAmount');

  const subtotal = Number(watchedAmount) || 0;
  const platformFee = useMemo(() => calcPlatformFee(subtotal), [subtotal]);
  const amountDue = useMemo(
    () => (subtotal > 0 ? parseFloat((subtotal + platformFee).toFixed(2)) : 0),
    [subtotal, platformFee]
  );

  const fetchClients = async () => {
    if (!wallet?.address || demo) return; // demo: local-only, never cloud
    try {
      const { data, error: err } = await api.listClients();
      if (!err && data) setClients(data as Client[]);
    } catch (err) {
      console.warn('Supabase clients fetch failed (offline mode)', err);
    }
  };

  useEffect(() => { fetchClients(); }, [wallet?.address, demo]);

  const handleClientSelect = (clientId: string) => {
    setSelectedClientId(clientId);
    if (!clientId) { setValue('to', ''); return; }
    const selected = clients.find(c => c.id === clientId);
    if (selected) setValue('to', selected.name);
  };

  const handleAddNewClient = async () => {
    if (!newClientName.trim() || !wallet?.address) {
      warning('Please enter a client name');
      return;
    }
    setLoading(true);
    try {
      const localClient = {
        id: 'local-' + Date.now(),
        name: newClientName.trim(),
        email: newClientEmail.trim() || undefined,
        address: newClientAddress.trim() || undefined,
        city_state: newClientPhone.trim() || undefined,
      };

      // Always keep local; cloud only for real wallets
      if (demo) {
        setClients(prev => [localClient as Client, ...prev]);
        setSelectedClientId(localClient.id);
        setValue('to', localClient.name);
      } else {
        try {
          const { data, error: err } = await api.createClient({
            name: newClientName.trim(),
            email: newClientEmail.trim() || null,
            address: newClientAddress.trim() || null,
            city_state: newClientPhone.trim() || null,
          });
          if (!err && data) {
            setClients(prev => [data as Client, ...prev]);
            setSelectedClientId(data.id);
            setValue('to', data.name);
          } else {
            setClients(prev => [localClient as Client, ...prev]);
            setSelectedClientId(localClient.id);
            setValue('to', localClient.name);
          }
        } catch {
          setClients(prev => [localClient as Client, ...prev]);
          setSelectedClientId(localClient.id);
          setValue('to', localClient.name);
        }
      }

      setNewClientName(''); setNewClientEmail(''); setNewClientAddress(''); setNewClientPhone('');
      setShowNewClientForm(false);
      success('Client added');
    } catch (e) {
      console.error(e);
      error('Failed to add client');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const fee = calcPlatformFee(subtotal);
    const due = subtotal > 0 ? parseFloat((subtotal + fee).toFixed(2)) : 0;
    const xrpAmount = xrpRate > 0 && due > 0 ? due / xrpRate : 0;
    setValue('total', due);
    setValue('xrpAmount', parseFloat(xrpAmount.toFixed(6)));
  }, [subtotal, xrpRate, setValue]);

  const saveInvoice = async (formData: InvoiceFormData): Promise<Invoice | null> => {
    if (!formData.to || !formData.invoiceName) {
      warning('Please enter Invoice Name and Client');
      return null;
    }
    if (!wallet?.address) {
      warning('Please connect your wallet first');
      return null;
    }

    const serviceAmount = Number(formData.amount) || 0;
    const amountError = validateInvoiceAmount(serviceAmount);
    if (amountError) {
      warning(amountError);
      return null;
    }

    const fee = calcPlatformFee(serviceAmount);
    const due = parseFloat((serviceAmount + fee).toFixed(2));
    const xrpAmount = xrpRate > 0 ? parseFloat((due / xrpRate).toFixed(6)) : 0;

    const newInvoice: Invoice = {
      // Random suffix so ids can't be enumerated from a timestamp (SuperGrok PR #13 S1).
      id: newInvoiceId(),
      from: formData.invoiceName,
      to: formData.to,
      items: [{ desc: formData.description, qty: 1, price: serviceAmount }],
      subtotal: serviceAmount,
      platformFee: fee,
      feeRate: PLATFORM_FEE_RATE,
      total: due,
      xrpAmount,
      receiver: wallet.address, // pays only into the creator's connected wallet
      dueDate: formData.dueDate,
      description: formData.description,
      status: 'draft',
      created_at: new Date().toISOString(),
      user_id: wallet.address,
    };

    // Real wallets: save to the server first so the unpaid-fee block can stop it.
    // Demo sandbox: never write to shared cloud.
    if (!demo) {
      const { error: insErr, code } = await api.createInvoice({
        id: newInvoice.id,
        from_name: newInvoice.from,
        to_name: newInvoice.to,
        items: newInvoice.items,
        total: newInvoice.total,
        xrp_amount: newInvoice.xrpAmount,
        receiver: newInvoice.receiver,
        due_date: newInvoice.dueDate,
        description: newInvoice.description,
      });
      if (code === 'FEE_DUE') {
        warning(insErr || 'Pay the outstanding platform fee before creating new invoices.');
        return null;
      }
      if (insErr) {
        console.warn('Cloud insert failed (saved locally)', insErr);
        warning(`Invoice saved on this device only (${insErr}). It has no payment link or destination tag until it is saved to your account.`);
      }
    }

    try {
      const existing = JSON.parse(localStorage.getItem('invoices') || '[]');
      localStorage.setItem('invoices', JSON.stringify([newInvoice, ...existing]));
      window.dispatchEvent(new Event('invoices-updated'));
    } catch (e) {
      console.error('localStorage save failed', e);
    }

    onSuccess?.(newInvoice);
    return newInvoice;
  };

  const triggerPlatformFeePayment = async (invoice: Invoice) => {
    if (demo) return; // no real Xaman fee in demo
    try {
      setMintStatus('Creating platform fee payment...');
      const res = await fetch('/api/xaman/pay-fee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice: { id: invoice.id }, feeAsset: 'RLUSD' }),
      });

      const data = await res.json();
      if (!res.ok) {
        console.warn('Fee payment payload failed:', data.error);
        warning('Mint succeeded. Platform fee payment could not be created automatically.');
        return;
      }

      if (data.next) {
        setMintStatus('Approve platform fee in Xaman...');
        info(`Approve platform fee of $${data.feeUsd?.toFixed(2) || '0.00'} in Xaman`);
        window.open(data.next, '_blank');
      }
    } catch (err) {
      console.warn('Auto fee payment error:', err);
      warning('Mint succeeded. Please pay the platform fee manually if prompted.');
    }
  };

  const onSubmit: SubmitHandler<InvoiceFormData> = async (formData) => {
    setLoading(true);
    try {
      const inv = await saveInvoice(formData);
      if (inv) {
        success('Invoice saved as draft — free. Activate later to pay the small platform fee.');
        reset({
          invoiceName: '',
          to: '',
          description: '',
          amount: 0,
          total: 0,
          xrpAmount: 0,
          receiver: formData.receiver,
          dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        });
        setSelectedClientId('');
        setShowNewClientForm(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleMint = async () => {
    const formValues = watch();
    const serviceAmount = Number(formValues.amount) || 0;

    if (serviceAmount < MIN_MINT_USD) {
      warning(
        `NFT mint is optional and only available on invoices of $${MIN_MINT_USD}+. Save the draft now — no $50 fee to use UrsaDeFi.`
      );
      return;
    }
    if (!formValues.invoiceName || !formValues.to) {
      warning('Please fill Invoice Name and Client before minting');
      return;
    }
    if (!wallet?.address) {
      warning('Please connect your wallet first');
      return;
    }

    // Demo: mint is simulated as local-only record (no Xaman / no cloud)
    if (demo) {
      setLoading(true);
      setMintStatus('Saving demo invoice...');
      const invoice = await saveInvoice(formValues as InvoiceFormData);
      if (invoice) {
        setMintStatus(null);
        success('Demo draft saved locally — connect Xaman for real minting');
        reset({
          invoiceName: '',
          to: '',
          description: '',
          amount: 0,
          total: 0,
          xrpAmount: 0,
          receiver: formValues.receiver,
          dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        });
        setSelectedClientId('');
      }
      setLoading(false);
      setMintStatus(null);
      return;
    }

    setLoading(true);
    setMintStatus('Saving invoice...');

    try {
      const invoice = await saveInvoice(formValues as InvoiceFormData);
      if (!invoice) {
        setLoading(false);
        setMintStatus(null);
        return;
      }

      setMintStatus('Creating Xaman payload...');
      const res = await fetch('/api/xaman/mint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create mint payload');
      if (!data.next || !data.uuid) throw new Error('No Xaman deep link returned');

      setMintStatus('Open Xaman and approve the mint...');
      info('Open Xaman and approve the mint');
      window.open(data.next, '_blank');

      const uuid = data.uuid;
      let attempts = 0;
      const maxAttempts = 60;

      const poll = async (): Promise<void> => {
        attempts += 1;
        setMintStatus(`Waiting for signature... (${attempts})`);

        try {
          const resolveRes = await fetch('/api/xaman/resolve-mint', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ uuid, invoiceId: invoice.id }),
          });
          const resolveData = await resolveRes.json();

          if (resolveData.signed && resolveData.nftokenId) {
            setMintStatus('Minted! Saving NFT ID...');

            try {
              const existing: any[] = JSON.parse(localStorage.getItem('invoices') || '[]');
              const next = existing.map((i) =>
                i.id === invoice.id
                  ? { ...i, nftoken_id: resolveData.nftokenId, xrpl_tx_hash: resolveData.txid, status: 'minted' }
                  : i
              );
              localStorage.setItem('invoices', JSON.stringify(next));
            } catch {}

            {
              const { error: upErr } = await api.setInvoiceStatus(invoice.id, 'minted', {
                nftoken_id: resolveData.nftokenId,
                xrpl_tx_hash: resolveData.txid,
              });
              if (upErr) console.warn('Cloud NFT update failed', upErr);
            }

            window.dispatchEvent(new Event('invoices-updated'));
            success(`Minted successfully · ${resolveData.nftokenId.slice(0, 12)}…`);

            await triggerPlatformFeePayment({
              ...invoice,
              nftoken_id: resolveData.nftokenId,
              status: 'minted',
            });

            setMintStatus(null);
            setLoading(false);

            reset({
              invoiceName: '',
              to: '',
              description: '',
              amount: 0,
              total: 0,
              xrpAmount: 0,
              receiver: formValues.receiver,
              dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            });
            setSelectedClientId('');
            return;
          }

          if (resolveData.expired) {
            setMintStatus(null);
            setLoading(false);
            error('Xaman payload expired. Please try again.');
            return;
          }

          if (attempts >= maxAttempts) {
            setMintStatus(null);
            setLoading(false);
            warning('Timed out waiting for signature. Check Activity if you already signed.');
            return;
          }

          setTimeout(poll, 2500);
        } catch (err) {
          console.error('Poll error', err);
          if (attempts < maxAttempts) setTimeout(poll, 2500);
          else {
            setMintStatus(null);
            setLoading(false);
          }
        }
      };

      setTimeout(poll, 4000);
    } catch (e: any) {
      console.error(e);
      setMintStatus(null);
      setLoading(false);
      error(e.message || 'Mint failed');
    }
  };

  const secondaryButton = 'btn btn-secondary w-full';
  const fieldClass = 'ui-field';

  const belowInvoiceMin = subtotal > 0 && subtotal < MIN_INVOICE_USD;
  const belowMintMin = subtotal > 0 && subtotal < MIN_MINT_USD;

  return (
    <div className="space-y-5">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="field-label">INVOICE NAME</label>
          <input
            {...register('invoiceName', { required: 'Invoice name is required' })}
            className={fieldClass}
            placeholder="Project Alpha - Phase 1"
          />
          {errors.invoiceName && <p className="text-[var(--danger)] text-xs mt-1">{errors.invoiceName.message}</p>}
        </div>

        <div>
          <div className="flex items-center justify-between gap-3 mb-1.5">
            <label className="field-label mb-0">TO (Client / Company)</label>
            <button
              type="button"
              onClick={() => setShowNewClientForm(!showNewClientForm)}
              className="btn btn-sm btn-secondary"
            >
              {showNewClientForm ? 'Cancel' : '+ New Client'}
            </button>
          </div>

          {clients.length > 0 && !showNewClientForm && (
            <select
              value={selectedClientId}
              onChange={(e) => handleClientSelect(e.target.value)}
              className={`${fieldClass} mb-2`}
            >
              <option value="">-- Select existing client --</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          )}

          {showNewClientForm && (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[var(--r-md)] p-4 mb-3 space-y-3">
              <input type="text" placeholder="Client / Company Name *" value={newClientName} onChange={(e) => setNewClientName(e.target.value)} className={fieldClass} />
              <input type="email" placeholder="Email (optional)" value={newClientEmail} onChange={(e) => setNewClientEmail(e.target.value)} className={fieldClass} />
              <input type="text" placeholder="Address (optional)" value={newClientAddress} onChange={(e) => setNewClientAddress(e.target.value)} className={fieldClass} />
              <input type="text" placeholder="Phone (optional)" value={newClientPhone} onChange={(e) => setNewClientPhone(e.target.value)} className={fieldClass} />
              <button
                type="button"
                onClick={handleAddNewClient}
                disabled={loading || !newClientName.trim()}
                className="btn btn-secondary w-full"
              >
                Save New Client
              </button>
            </div>
          )}

          <input
            {...register('to', { required: 'Client is required' })}
            className={fieldClass}
            placeholder="Client name or email"
          />
          {errors.to && <p className="text-[var(--danger)] text-xs mt-1">{errors.to.message}</p>}
        </div>

        <div>
          <label className="field-label">DESCRIPTION (max 1500 characters)</label>
          <textarea
            {...register('description', { maxLength: 1500 })}
            rows={5}
            maxLength={1500}
            className={`${fieldClass} h-auto min-h-[120px] py-3 resize-y`}
            placeholder="Detailed description of work..."
          />
          <p className="text-xs leading-4 text-[var(--text-3)] text-right mt-1 tabular-nums">{watch('description')?.length || 0}/1500</p>
        </div>

        <div className="grid grid-cols-2 gap-4 items-end">
          <div>
            <label className="field-label">SERVICE AMOUNT (USD)</label>
            <input
              type="number"
              step="0.01"
              min={MIN_INVOICE_USD}
              {...register('amount', {
                valueAsNumber: true,
                required: true,
                min: { value: MIN_INVOICE_USD, message: `Minimum invoice amount is $${MIN_INVOICE_USD}` },
              })}
              className={`${fieldClass} tabular-nums`}
            />
            {belowInvoiceMin && (
              <p className="text-[var(--warning)] text-xs mt-1">Minimum service amount is ${MIN_INVOICE_USD}</p>
            )}
            {errors.amount && <p className="text-[var(--danger)] text-xs mt-1">{errors.amount.message}</p>}
          </div>
          <div>
            <label className="field-label">DUE DATE</label>
            <input type="date" {...register('dueDate')} className={`${fieldClass} tabular-nums`} />
          </div>
        </div>

        {subtotal > 0 && (
          <div className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2 text-sm leading-5 tabular-nums">
            <div className="flex justify-between gap-3 text-[var(--text-2)]">
              <span>Service subtotal</span>
              <span className="text-[var(--text)] font-medium whitespace-nowrap">{fmtUsd(subtotal)}</span>
            </div>
            <div className="flex justify-between gap-3 text-[var(--text-2)]">
              <span>
                Platform fee ({PLATFORM_FEE_PERCENT_LABEL}) — included in the client total; you send it to UrsaDeFi after your client pays
              </span>
              <span className="text-[var(--text)] font-medium whitespace-nowrap">{fmtUsd(platformFee)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[var(--border)] font-semibold text-[var(--text)]">
              <span>Amount due</span>
              <span>{fmtUsd(amountDue)}</span>
            </div>
            <div className="text-xs leading-4 text-[var(--text-3)]">
              ≈ {fmtApprox(watchedXrp)} XRP (auto) · Drafts are free
            </div>
          </div>
        )}

        {mintStatus && (
          <div className="text-sm text-[var(--accent)] text-center py-1" role="status">
            {mintStatus}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2">
          <button type="submit" disabled={loading || belowInvoiceMin} className={secondaryButton}>
            Save draft (free)
          </button>
          {/* Mint is hidden here: a new invoice is an unpaid draft. Minting unlocks on the invoice
              card once the invoice is paid and its platform fee is settled. */}
          {!belowMintMin && subtotal > 0 && (
            <p className="text-xs leading-4 text-[var(--text-3)] text-center">
              Optional NFT mint becomes available on the invoice after it is paid and the platform fee is settled.
            </p>
          )}
          {belowMintMin && subtotal > 0 && (
            <p className="text-xs leading-4 text-[var(--text-3)] text-center">
              NFT mint is optional and only for invoices of ${MIN_MINT_USD}+.
              It is <strong className="text-[var(--text-2)]">not</strong> a charge to use UrsaDeFi.
            </p>
          )}
        </div>

        <div>
          <div className="mb-1.5 text-[13px] font-medium leading-5 text-[var(--text-2)]" id="receiver-ro-label">Payments go to your connected wallet</div>
          {/* Read-only: shows the connected address truncated in the middle; full value in title and for screen readers. */}
          <div className="ro-field" role="group" aria-labelledby="receiver-ro-label" data-testid="receiver-ro">
            <span className="ro-field__value" title={wallet?.address || undefined}>
              <span aria-hidden="true">{wallet?.address ? shortAddress(wallet.address) : '—'}</span>
              <span className="sr-only">{wallet?.address || 'No wallet connected'}</span>
            </span>
            {wallet?.address && <CopyButton value={wallet.address} ariaLabel="Copy wallet address" />}
          </div>
        </div>

        <div className="text-xs leading-4 text-[var(--text-3)] text-center">
          Free drafts · Platform fee {PLATFORM_FEE_PERCENT_LABEL} on activate ·
          Min invoice ${MIN_INVOICE_USD} · Optional NFT on ${MIN_MINT_USD}+ invoices only
          {demo ? ' · Demo sandbox (local only)' : ''}
        </div>
      </form>

      <div className="pt-1">
        <BrowserInvoicePDF
          invoice={{
            id: 'PREVIEW-' + Date.now(),
            from: watch('invoiceName') || 'Invoice',
            to: watch('to') || 'Client',
            items: [{ desc: watch('description') || 'Professional services', qty: 1, price: subtotal }],
            subtotal,
            platformFee,
            feeRate: PLATFORM_FEE_RATE,
            total: amountDue,
            xrpAmount: watch('xrpAmount') || 0,
            receiver: wallet?.address || '',
            description: watch('description') || '',
          } as Invoice}
        />
      </div>
    </div>
  );
}
