import { storefrontRequestSignal } from '@merchi/error-catch';
import { encodeMerchiApiData } from './helpers';
import { ProductType } from '../types';
import { appendClientToOwnDraft, cleanClientFiles } from '../utils';
import { getMerchiSourceJobTagEntities } from '../merchi_source';
import { jobSourceFieldsForApi } from '../job_source';

export async function submitBuyNow(urlApi: string, jobJson: any, testCheckout = false) {
  const clientFiles = cleanClientFiles(jobJson.clientFiles || []);
  const tags = getMerchiSourceJobTagEntities() || [];
  const job = appendClientToOwnDraft({...jobJson, ...jobSourceFieldsForApi(), clientFiles, tags});
  const itmes = job?.items || [];
  delete job.billing;
  const invoice = {
    client: job.client,
    shipping: job.billing,
    itmes,
    jobs: [job],
    shipments: job.shipment ? [job.shipment] : undefined,
  };
  const formData = encodeMerchiApiData(invoice);
  const fetchOptions: RequestInit = {method: 'POST', mode: 'cors', body: formData, signal: storefrontRequestSignal()};
  return await fetch(
    `${urlApi}${testCheckout ? 'public-test-buy' : 'public-supplier-buy'}/`,
    fetchOptions,
  );
}

export async function submitQuoteRequest(urlApi: string, jobJson: any, testCheckout = false) {
  const clientFiles = cleanClientFiles(jobJson.clientFiles || []);
  const tags = getMerchiSourceJobTagEntities() || [];
  const job = appendClientToOwnDraft({...jobJson, ...jobSourceFieldsForApi(), clientFiles, tags});
  const viewAttr = jobJson.product.productType === ProductType.SUPPLIER_MOD ?
    'mod' : 'supplier';
  const formData = encodeMerchiApiData(job);
  const fetchOptions: RequestInit = {method: 'POST', mode: 'cors', body: formData, signal: storefrontRequestSignal()};
  return await fetch(
    `${urlApi}public-${testCheckout ? 'test' : viewAttr}-quote/`,
    fetchOptions,
  );
}
