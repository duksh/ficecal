// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StartApp } from '../src/start/StartApp';
import { App } from '../src/App';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

describe('<StartApp /> executive front door', () => {
  it('opens on the business question, with cloud and AI as the two doors that feed it', async () => {
    render(<StartApp />);
    expect(screen.getByRole('heading', { level: 1, name: 'Will your business make money? And when?' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Check my business' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Check my cloud bill' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Check an AI use case' }).length).toBeGreaterThan(0);
    // The business example is worked out live: 500 customers to break even.
    expect(screen.getByText('500 customers')).toBeTruthy();
    // The live cloud example comes from the engine: Rs 184,800 for the Rs 2,000,000 example bill.
    await userEvent.click(screen.getAllByRole('tab', { name: 'Cloud bill' })[0]!);
    expect(screen.getByText('Rs 184,800')).toBeTruthy();
  });

  it('business door: shows loss today, break-even, months and cash, and updates live', async () => {
    render(<StartApp />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Check my business' })[0]!);
    expect(screen.getByRole('heading', { level: 1, name: 'Will my business make money?' })).toBeTruthy();
    expect(screen.getByText('Making a loss')).toBeTruthy();
    expect(screen.getByText(/You lose about Rs 120,000 a month today. You need 500 customers to break even, which at your growth rate takes about 7 months/)).toBeTruthy();
    expect(screen.getByText('7 months')).toBeTruthy();
    expect(screen.getByText('Rs 1,400')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Break-even chart/ })).toBeTruthy();
    // Raise customers past break-even: the verdict turns to profit.
    const customers = screen.getByRole('spinbutton', { name: 'Customers today' });
    await userEvent.clear(customers);
    await userEvent.type(customers, '800');
    expect(screen.getByText('Making a profit')).toBeTruthy();
    expect(screen.getByText(/You make about Rs 180,000 a month/)).toBeTruthy();
    // Price below cost per customer: never.
    const price = screen.getByRole('spinbutton', { name: 'Price per customer' });
    await userEvent.clear(price);
    await userEvent.type(price, '300');
    expect(screen.getByText('Not viable at this price')).toBeTruthy();
  });

  it('business door: what-ifs move the break-even point and show the trade-off', async () => {
    render(<StartApp />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Check my business' })[0]!);
    await userEvent.click(screen.getByRole('checkbox', { name: /Commit to steady cloud usage/ }));
    expect(screen.getByText('500 → 490')).toBeTruthy();
    expect(screen.getByText(/Trade-off: the commitment adds Rs 5,184 of fixed cost/)).toBeTruthy();
    await userEvent.click(screen.getByRole('checkbox', { name: /Let AI answer support tickets/ }));
    expect(screen.getByText(/Setup Rs 500,000 is added to the cash you need/)).toBeTruthy();
    const share = screen.getByLabelText(/Share link/) as HTMLInputElement;
    expect(share.value).toContain('check=business');
    expect(share.value).toContain('commit=1');
    expect(share.value).toContain('aisupport=1');
  });

  it('business door: the cloud check feeds cloud cost per customer', async () => {
    render(<StartApp />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Check my cloud bill' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.type(screen.getByLabelText(/how many customers/), '40000');
    await userEvent.click(screen.getByRole('button', { name: 'See my verdict' }));
    await userEvent.click(screen.getByRole('button', { name: 'FiceCal' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Check my business' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: /^Use my cloud check \(Rs\s50\.00\)$/ }));
    expect(screen.queryByRole('button', { name: /Use my cloud check/ })).toBeNull();
    expect((screen.getByRole('spinbutton', { name: 'Cloud per customer' }) as HTMLInputElement).value).toBe('50');
  });

  it('business door: unit economics: LTV:CAC, 12-month margins and cost per customer by tag', async () => {
    render(<StartApp />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Check my business' })[0]!);
    // Café: margin 600, churn 3%, CAC Rs 2,000 → LTV Rs 20,000, 10 : 1, payback 3.3 months
    expect(screen.getByText('Worth winning')).toBeTruthy();
    expect(screen.getByText('Rs 20,000')).toBeTruthy();
    expect(screen.getByText('10 : 1')).toBeTruthy();
    expect(screen.getByText('3.3 months')).toBeTruthy();
    // Margins: gross 60%, operating −40% now, rising
    expect(screen.getByText('60%')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Operating margin each month/ })).toBeTruthy();
    // Tags from the sample bill (USD): team app, data, and unowned
    const csv = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-sample.csv'), 'utf8');
    const input = screen.getByLabelText('Choose a FOCUS CSV') as HTMLInputElement;
    await userEvent.upload(input, new File([csv], 'bill.csv', { type: 'text/csv' }));
    expect(await screen.findByText('No tag: nobody owns this')).toBeTruthy();
    expect(screen.getByText('app')).toBeTruthy();
    expect(screen.getByText('18.8%')).toBeTruthy();
    // Raising churn makes the customer worth less
    const churn = screen.getByRole('spinbutton', { name: 'Customers who leave each month' });
    await userEvent.clear(churn);
    await userEvent.type(churn, '40');
    expect(screen.getByText('Losing money on each customer')).toBeTruthy();
  });

  it('business door: a share link reopens the same answer in French', () => {
    window.location.hash = '#/start?check=business&fixed=300000&price=1000&other=350&cloud=50&ai=0&customers=300&growth=8&cur=MUR&lang=fr';
    render(<StartApp />);
    expect(screen.getByRole('heading', { level: 1, name: 'Mon entreprise gagnera-t-elle de l’argent ?' })).toBeTruthy();
    expect(screen.getByText('En perte')).toBeTruthy();
  });

  it('walks the cloud check to a verdict with labelled assumptions and a share link', async () => {
    render(<StartApp />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Check my cloud bill' })[0]!);
    expect(screen.getByText('Question 1 of 3')).toBeTruthy();
    const bill = screen.getByLabelText(/monthly cloud bill/);
    await userEvent.clear(bill);
    await userEvent.type(bill, '1000000');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const cover = screen.getByLabelText(/under a commitment/);
    await userEvent.clear(cover);
    await userEvent.type(cover, '10');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.type(screen.getByLabelText(/how many customers/), '20000');
    await userEvent.click(screen.getByRole('button', { name: 'See my verdict' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Your verdict' })).toBeTruthy();
    expect(screen.getByText('Clear room to save')).toBeTruthy();
    // 1,000,000 × 0.6 × (0.8 − 0.1) × 0.28 = 117,600
    expect(screen.getAllByText('Rs 117,600').length).toBeGreaterThan(0);
    expect(screen.getByText('Rs 50.00 → Rs 44.12')).toBeTruthy();
    expect(screen.getAllByText('Not measured').length).toBeGreaterThan(0);
    const link = screen.getByLabelText(/Share link/) as HTMLInputElement;
    expect(link.value).toBe('https://duksh.github.io/ficecal/#/start?check=cloud&bill=1000000&cover=10&traced=65&customers=20000&cur=MUR&lang=en');
  });

  it('blocks Next with a readable message when an answer is out of range', async () => {
    render(<StartApp />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Check my cloud bill' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const cover = screen.getByLabelText(/under a commitment/);
    await userEvent.clear(cover);
    await userEvent.type(cover, '150');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('alert').textContent).toMatch(/range/);
    expect(screen.getByText('Question 2 of 3')).toBeTruthy();
  });

  it('opens a shared AI link straight on the verdict, in French and euros', () => {
    window.location.hash = '#/start?check=ai&task=support&volume=20000&hand=2&cur=EUR&lang=fr';
    render(<StartApp />);
    expect(screen.getByRole('heading', { level: 1, name: 'Votre verdict' })).toBeTruthy();
    expect(screen.getByText('Devrait faire économiser')).toBeTruthy();
    expect(document.documentElement.lang).toBe('fr');
    expect(screen.getByText(/Converti à environ 0,92 par dollar américain/)).toBeTruthy();
  });

  it('expert view opens the formula and lists the FOCUS columns', async () => {
    window.location.hash = '#/start?check=cloud&bill=2000000&cover=25&traced=65&cur=MUR&lang=en';
    render(<StartApp />);
    expect(screen.queryByText(/FOCUS columns/)).toBeNull();
    await userEvent.click(screen.getByLabelText('Expert'));
    const expert = screen.getByRole('heading', { name: /FOCUS columns/ }).parentElement!;
    expect(within(expert).getByText('CommitmentDiscountStatus')).toBeTruthy();
    expect(screen.getByText(/Rs 2,000,000 × 60% × \(80% − 25%\) × 28% = Rs 184,800/)).toBeTruthy();
  });

  it('switching currency converts the answer, so the verdict keeps its meaning', async () => {
    window.location.hash = '#/start?check=cloud&bill=2000000&cover=25&traced=65&cur=MUR&lang=en';
    render(<StartApp />);
    await userEvent.selectOptions(screen.getByLabelText('Currency'), 'USD');
    expect(screen.getByText('Clear room to save')).toBeTruthy();
    expect((screen.getByLabelText(/Share link/) as HTMLInputElement).value).toContain('bill=43478&');
  });
});

describe('<StartApp /> measured mode', () => {
  const SAMPLE = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-sample.csv'), 'utf8');

  it('loading a FOCUS bill fills the bill and cover, asks only about owners, and labels figures "From your bill"', async () => {
    render(<StartApp />);
    await userEvent.upload(screen.getByLabelText('Choose a FOCUS file'), new File([SAMPLE], 'bill.csv', { type: 'text/csv' }));
    expect(await screen.findByText('Question 3 of 3')).toBeTruthy();
    expect(screen.getByText(/Read \d+ rows over 2 months in USD/)).toBeTruthy();
    expect((screen.getByLabelText('Currency') as HTMLSelectElement).value).toBe('USD');
    await userEvent.click(screen.getByRole('button', { name: 'See my verdict' }));
    expect(screen.getByText('Measured from your bill (2 months).')).toBeTruthy();
    expect(screen.getAllByText('From your bill').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('Unused commitment a month')).toBeTruthy();
    expect(screen.getByText('$39.80')).toBeTruthy();
    expect((screen.getByLabelText(/Share link/) as HTMLInputElement).value).toContain('&source=bill&months=2&unused=39.8&util=90.1');
  });

  it('editing the bill afterwards drops the "From your bill" label for it', async () => {
    render(<StartApp />);
    await userEvent.upload(screen.getByLabelText('Choose a FOCUS file'), new File([SAMPLE], 'bill.csv', { type: 'text/csv' }));
    await screen.findByText('Question 3 of 3');
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    const bill = screen.getByLabelText(/monthly cloud bill/);
    await userEvent.clear(bill);
    await userEvent.type(bill, '5000');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'See my verdict' }));
    expect(screen.queryByText(/Measured from your bill/)).toBeNull();
  });

  it('explains a file that is not a cost and usage bill', async () => {
    const SKU = readFileSync(resolve(__dirname, '../public/samples/focus-1.5-sku-price-sample.csv'), 'utf8');
    render(<StartApp />);
    await userEvent.upload(screen.getByLabelText('Choose a FOCUS file'), new File([SKU], 'prices.csv', { type: 'text/csv' }));
    expect(await screen.findByText(/This is a FOCUS sku-price file/)).toBeTruthy();
  });
});

describe('<StartApp /> one-pager and method', () => {
  it('the one-pager shows the verdict, board checks and a print button', async () => {
    window.location.hash = '#/start?check=cloud&bill=2000000&cover=25&traced=65&cur=MUR&lang=en';
    render(<StartApp />);
    await userEvent.click(screen.getByRole('button', { name: 'One page for the board' }));
    expect(screen.getByRole('heading', { level: 1, name: /FiceCal one-page summary: Cloud bill check/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Print or save as PDF' })).toBeTruthy();
    const checks = screen.getByRole('table');
    expect(within(checks).getByRole('row', { name: /named owner.*Partly.*65%/ })).toBeTruthy();
    expect(within(checks).getByRole('row', { name: /not list price.*Does not hold.*25%/ })).toBeTruthy();
    expect(screen.getByText(/check=cloud&bill=2000000/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the verdict' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Your verdict' })).toBeTruthy();
  });

  it('How we calculate walks through the cloud example with the engine’s numbers, in the chosen currency', async () => {
    render(<StartApp />);
    await userEvent.click(screen.getByRole('button', { name: 'How we calculate' }));
    expect(screen.getByRole('heading', { level: 1, name: 'How we calculate' })).toBeTruthy();
    expect(screen.getByText('Rs 184,800')).toBeTruthy();
    expect(screen.getByText('Rs 50.00 → Rs 45.38')).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText('Currency'), 'EUR');
    expect(screen.queryByText('Rs 184,800')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open an issue' }).getAttribute('href')).toBe('https://github.com/duksh/ficecal/issues');
  });

  it('the one-pager works in French for the AI check', async () => {
    window.location.hash = '#/start?check=ai&task=support&volume=20000&hand=95&cur=MUR&lang=fr';
    render(<StartApp />);
    await userEvent.click(screen.getByRole('button', { name: 'Une page pour le conseil' }));
    expect(screen.getByRole('row', { name: /moins cher que la tâche.*Vérifié/ })).toBeTruthy();
    expect(screen.getByRole('row', { name: /fréquence l’IA réussit.*Non mesuré/ })).toBeTruthy();
  });
});

describe('<App /> routing', () => {
  it('Home links to the front door with its first card', () => {
    window.location.hash = '#/home';
    render(<App />);
    const link = screen.getByRole('link', { name: /Will my business make money\? And when\?/ });
    expect(link.getAttribute('href')).toBe('#/start');
  });

  it('#/start renders the front door without the panel menu', () => {
    window.location.hash = '#/start';
    render(<App />);
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: /Will your business make money/ })).toBeTruthy();
  });

  it('the panel menu is unchanged and does not link to #/start', () => {
    window.location.hash = '#/home';
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link')).toHaveLength(9);
    expect(within(nav).queryByRole('link', { name: /start/i })).toBeNull();
  });
});
