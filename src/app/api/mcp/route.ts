import { NextRequest, NextResponse } from 'next/server';
import { calcPlatformFee, PLATFORM_FEE_PERCENT_LABEL, MIN_INVOICE_AMOUNT_USD, validateInvoiceAmount } from '@/lib/constants';
import { C } from '@/lib/site-copy';
import { DEFAULT_ASSET, SETTLEMENT_ASSETS } from '@/lib/stablecoins';
import { canUsePlatformFeatures, isSettled, isPaidFeeDue, statusLabel } from '@/lib/invoice-status';

/**
 * Lightweight MCP-style tool surface for AI agents (GEO / agent discovery).
 * POST { tool, arguments }
 */
export async function GET() {
  return NextResponse.json({
    name: 'Ursa Invoice',
    version: '1.0',
    description: `${C.C1} ${C.C4} ${C.C5} ${C.C6} ${C.C9}`,
    tools: [
      {
        name: 'get_product_rules',
        description: 'Fee model, key handling (wallet to wallet; signed in Xaman) and export regions',
      },
      {
        name: 'quote_platform_fee',
        description: `Quote ${PLATFORM_FEE_PERCENT_LABEL} platform fee from USD subtotal`,
        parameters: { subtotalUsd: 'number' },
      },
      {
        name: 'invoice_feature_gate',
        description: 'Whether CSV/mint unlock for a given status',
        parameters: { status: 'string' },
      },
      {
        name: 'list_settlement_rails',
        description: 'Supported settlement options',
      },
    ],
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const tool = String(body.tool || body.name || '');
    const args = body.arguments || body.args || {};

    switch (tool) {
      case 'get_product_rules':
        return NextResponse.json({
          keys: C.C9,
          monthly_fee: false,
          platform_fee_rate: PLATFORM_FEE_PERCENT_LABEL,
          platform_fee_min_usd: null,
          min_invoice_usd: MIN_INVOICE_AMOUNT_USD,
          fee_when: 'client_paid',
          fee_assets: ['RLUSD', 'XRP'],
          default_fee_asset: 'RLUSD',
          unlock_on_settled: ['tax_csv', 'mint_nft'],
          tax_regions: ['US', 'Europe', 'Japan'],
          default_settlement_asset: DEFAULT_ASSET,
          settlement_assets: SETTLEMENT_ASSETS,
          settlement_rails: ['xrpl_rlusd', 'xrpl_usdc', 'xrpl_xrp', 'external'],
        });

      case 'quote_platform_fee': {
        const subtotal = Number(args.subtotalUsd ?? args.subtotal ?? 0);
        const fee = calcPlatformFee(subtotal);
        return NextResponse.json({
          subtotalUsd: subtotal,
          feeUsd: fee,
          rate: PLATFORM_FEE_PERCENT_LABEL,
          minInvoiceUsd: MIN_INVOICE_AMOUNT_USD,
          invoiceAmountError: validateInvoiceAmount(subtotal),
          note: `${C.C7} ${C.C8}`,
        });
      }

      case 'invoice_feature_gate': {
        const status = String(args.status || 'draft');
        return NextResponse.json({
          status,
          label: statusLabel(status),
          paid_fee_due: isPaidFeeDue(status),
          settled: isSettled(status),
          can_export_tax_csv: canUsePlatformFeatures(status),
          can_mint: canUsePlatformFeatures(status),
          fee_required: !canUsePlatformFeatures(status),
        });
      }

      case 'list_settlement_rails':
        // C4: RLUSD is the default settlement asset, and USDC and XRP are also supported.
        return NextResponse.json({
          default: 'xrpl_rlusd',
          summary: C.C4,
          rails: [
            { id: 'xrpl_rlusd', asset: 'RLUSD', label: 'RLUSD on XRPL', default: true, note: C.C13 },
            { id: 'xrpl_usdc', asset: 'USDC', label: 'USDC on XRPL', default: false, note: C.C13 },
            { id: 'xrpl_xrp', asset: 'XRP', label: 'XRP on XRPL', default: false, note: C.C12 },
            { id: 'external', label: 'External / bank / other', default: false },
          ],
        });

      default:
        return NextResponse.json(
          { error: `Unknown tool: ${tool}`, hint: 'GET /api/mcp for tool list' },
          { status: 400 }
        );
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'MCP error' }, { status: 500 });
  }
}
