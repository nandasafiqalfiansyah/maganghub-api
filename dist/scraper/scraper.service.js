"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScraperService = void 0;
const common_1 = require("@nestjs/common");
let ScraperService = class ScraperService {
    baseUrl = process.env.MAGANG_HUB_BASE_URL?.replace(/\/$/, '') ||
        'https://maganghub.kemnaker.go.id';
    kemnakerApiBaseUrl = process.env.KEMNAKER_API_BASE_URL?.replace(/\/$/, '') ||
        'https://api.kemnaker.go.id/maganghub';
    async scrapeInternships(query) {
        const fetchedAt = new Date().toISOString();
        const notes = [];
        const limit = this.normalizeLimit(query.limit);
        const page = this.normalizePage(query.page);
        const apiResult = await this.fetchVacanciesFromV2Api(query, page, limit, notes);
        let sourceUrl = apiResult.sourceUrl;
        let candidates = apiResult.items;
        if (!candidates.length) {
            const rscResult = await this.fetchVacanciesFromRsc(query, page, notes);
            if (rscResult.items.length) {
                candidates = rscResult.items;
                sourceUrl = rscResult.sourceUrl;
            }
        }
        const merged = this.uniqueByUrl(candidates);
        const filtered = this.filterInternships(merged, query);
        const limited = filtered.slice(0, limit);
        if (!limited.length) {
            notes.push('Tidak ada data lowongan yang cocok atau tersedia dari MagangHub Kemnaker.');
        }
        return {
            sourceUrl,
            fetchedAt,
            total: limited.length,
            items: limited,
            notes: notes.length ? notes : undefined,
        };
    }
    async scrapeCompanies(query) {
        const params = new URLSearchParams({
            page: query.page || '1',
            limit: query.limit || query.per_page || '21',
        });
        if (query.order_direction) {
            params.set('order_direction', query.order_direction);
        }
        if (query.keyword?.trim()) {
            params.set('keyword', query.keyword.trim());
        }
        const sourceUrl = `${this.kemnakerApiBaseUrl}/onboarding/v2/organizers/verified?${params.toString()}`;
        let rows = await this.fetchKemnakerList(sourceUrl);
        let finalSourceUrl = sourceUrl;
        if (!rows.length) {
            const rscUrl = this.buildPenyelenggaraUrl(query);
            const rscRows = await this.fetchRscDataArray(rscUrl, 'initialData');
            if (rscRows.length) {
                rows = rscRows;
                finalSourceUrl = rscUrl;
            }
        }
        const companies = rows
            .map((item) => this.toCompanyItem(item))
            .filter((item) => item !== null);
        if (query.order_direction?.toUpperCase() === 'DESC') {
            companies.sort((a, b) => b.nama_perusahaan.localeCompare(a.nama_perusahaan));
        }
        return {
            sourceUrl: finalSourceUrl,
            fetchedAt: new Date().toISOString(),
            total: companies.length,
            companies,
        };
    }
    async scrapeProvinces(query) {
        const wantsAll = (query.limit || '').toLowerCase() === 'all' ||
            (query.per_page || '').toLowerCase() === 'all' ||
            (!query.limit && !query.per_page);
        const requestedLimit = wantsAll ? '100' : query.limit || query.per_page;
        const params = new URLSearchParams({
            page: query.page || '1',
            limit: requestedLimit,
        });
        if (query.keyword?.trim()) {
            params.set('keyword', query.keyword.trim());
        }
        const sourceUrl = `${this.kemnakerApiBaseUrl}/onboarding/v2/provinces?${params.toString()}`;
        const rows = wantsAll
            ? await this.fetchAllPaginated(`${this.kemnakerApiBaseUrl}/onboarding/v2/provinces`, params)
            : await this.fetchKemnakerList(sourceUrl);
        const provinces = rows
            .map((item) => this.toProvinceItem(item))
            .filter((item) => item !== null);
        if (query.order_direction?.toUpperCase() === 'DESC') {
            provinces.sort((a, b) => b.nama_propinsi.localeCompare(a.nama_propinsi));
        }
        return {
            sourceUrl,
            fetchedAt: new Date().toISOString(),
            total: provinces.length,
            items: provinces,
        };
    }
    async scrapeCities(query) {
        const wantsAll = (query.limit || '').toLowerCase() === 'all' ||
            (query.per_page || '').toLowerCase() === 'all' ||
            (!query.limit && !query.per_page);
        const requestedLimit = wantsAll ? '1000' : query.limit || query.per_page;
        const params = new URLSearchParams({
            page: query.page || '1',
            limit: requestedLimit,
        });
        if (query.keyword?.trim()) {
            params.set('keyword', query.keyword.trim());
        }
        const sourceUrl = `${this.kemnakerApiBaseUrl}/onboarding/v2/cities?${params.toString()}`;
        const rows = wantsAll
            ? await this.fetchAllPaginated(`${this.kemnakerApiBaseUrl}/onboarding/v2/cities`, params)
            : await this.fetchKemnakerList(sourceUrl);
        const cities = rows
            .map((item) => this.toCityItem(item))
            .filter((item) => item !== null);
        if (query.order_direction?.toUpperCase() === 'DESC') {
            cities.sort((a, b) => b.nama_kabupaten.localeCompare(a.nama_kabupaten));
        }
        return {
            sourceUrl,
            fetchedAt: new Date().toISOString(),
            total: cities.length,
            items: cities,
        };
    }
    async fetchVacanciesFromV2Api(query, page, limit, notes) {
        const keyword = query.keyword?.trim() || '';
        const company = query.company?.trim() || '';
        const searchTerm = keyword || company;
        const fetchLimit = company ? Math.max(limit, 100) : limit;
        const params = new URLSearchParams({
            page: String(page),
            limit: String(fetchLimit),
        });
        if (searchTerm) {
            params.set('keyword', searchTerm);
        }
        const sourceUrl = `${this.kemnakerApiBaseUrl}/vacancy/v2/vacancies/published?${params.toString()}`;
        const response = await this.safeFetch(sourceUrl, {
            accept: 'application/json',
        });
        if (!response.ok) {
            notes.push(`API v2 (${sourceUrl}) merespons status ${response.status}, mencoba fallback RSC.`);
            return { sourceUrl, items: [] };
        }
        const payload = await response.json();
        const items = this.parseJsonPayload(payload);
        return { sourceUrl, items };
    }
    async fetchVacanciesFromRsc(query, page, notes) {
        const params = new URLSearchParams();
        const searchTerm = query.keyword?.trim() || query.company?.trim() || '';
        if (searchTerm) {
            params.set('keyword', searchTerm);
        }
        if (page > 1) {
            params.set('page', String(page));
        }
        const qs = params.toString();
        const targetUrl = `${this.baseUrl}/magang-nasional/lowongan${qs ? `?${qs}` : ''}`;
        const rows = await this.fetchRscDataArray(targetUrl, 'initialVacancies');
        if (!rows.length) {
            notes.push(`Tidak menemukan initialVacancies dari ${targetUrl}`);
            return { sourceUrl: targetUrl, items: [] };
        }
        const items = rows
            .map((row) => this.toInternshipFromUnknown(row))
            .filter((item) => item !== null);
        return { sourceUrl: targetUrl, items };
    }
    async fetchRscDataArray(url, propName) {
        const rscResponse = await this.safeFetch(url, {
            accept: '*/*',
            rsc: '1',
            referer: `${this.baseUrl}/`,
            'next-url': '/',
        });
        if (rscResponse.ok) {
            const text = await rscResponse.text();
            const fromRsc = this.extractPropPayloadFromRsc(text, propName);
            if (fromRsc.length) {
                return fromRsc;
            }
            const decodedHtml = this.decodeNextFlightFromHtml(text);
            if (decodedHtml) {
                const fromHtml = this.extractPropPayloadFromRsc(decodedHtml, propName);
                if (fromHtml.length) {
                    return fromHtml;
                }
            }
        }
        const htmlResponse = await this.safeFetch(url, {
            accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        });
        if (!htmlResponse.ok) {
            return [];
        }
        const html = await htmlResponse.text();
        const decoded = this.decodeNextFlightFromHtml(html);
        return decoded ? this.extractPropPayloadFromRsc(decoded, propName) : [];
    }
    extractPropPayloadFromRsc(rscText, propName) {
        const jsonRaw = this.extractJsonObject(rscText, `"${propName}":`);
        if (!jsonRaw) {
            return [];
        }
        const parsed = this.tryParseJson(jsonRaw);
        return this.extractListFromPayload(parsed);
    }
    decodeNextFlightFromHtml(html) {
        const chunks = [];
        const regex = /self\.__next_f\.push\(\[\d+,("[\s\S]*?")\]\)/g;
        for (const match of html.matchAll(regex)) {
            const parsed = this.tryParseJson(match[1]);
            if (typeof parsed === 'string') {
                chunks.push(parsed);
            }
        }
        return chunks.join('');
    }
    extractJsonObject(source, marker) {
        const idx = source.indexOf(marker);
        if (idx === -1) {
            return null;
        }
        const braceStart = source.indexOf('{', idx + marker.length);
        if (braceStart === -1) {
            return null;
        }
        let depth = 0;
        let inString = false;
        let escaped = false;
        for (let i = braceStart; i < source.length; i++) {
            const ch = source[i];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (ch === '\\') {
                escaped = true;
                continue;
            }
            if (ch === '"') {
                inString = !inString;
                continue;
            }
            if (inString) {
                continue;
            }
            if (ch === '{') {
                depth++;
            }
            else if (ch === '}') {
                depth--;
                if (depth === 0) {
                    return source.slice(braceStart, i + 1);
                }
            }
        }
        return null;
    }
    buildPenyelenggaraUrl(query) {
        const params = new URLSearchParams();
        if (query.page && query.page !== '1') {
            params.set('page', query.page);
        }
        if (query.keyword?.trim()) {
            params.set('keyword', query.keyword.trim());
        }
        const qs = params.toString();
        return `${this.baseUrl}/magang-nasional/penyelenggara${qs ? `?${qs}` : ''}`;
    }
    async fetchAllPaginated(baseEndpoint, baseParams) {
        const firstUrl = `${baseEndpoint}?${baseParams.toString()}`;
        const firstRes = await this.safeFetch(firstUrl, {
            accept: 'application/json',
        });
        if (!firstRes.ok) {
            return [];
        }
        const firstPayload = await firstRes.json();
        const collected = [...this.extractListFromPayload(firstPayload)];
        const root = this.asRecord(firstPayload);
        const meta = this.asRecord(root?.meta);
        const lastPage = this.asNullableNumber(meta?.last_page) ??
            this.asNullableNumber(meta?.lastPage) ??
            1;
        const maxPages = Math.min(lastPage, 20);
        for (let current = 2; current <= maxPages; current++) {
            const pageParams = new URLSearchParams(baseParams);
            pageParams.set('page', String(current));
            const rows = await this.fetchKemnakerList(`${baseEndpoint}?${pageParams.toString()}`);
            if (!rows.length) {
                break;
            }
            collected.push(...rows);
        }
        return collected;
    }
    async fetchKemnakerList(url) {
        const response = await this.safeFetch(url, {
            accept: 'application/json',
        });
        if (!response.ok) {
            return [];
        }
        const payload = await response.json();
        return this.extractListFromPayload(payload);
    }
    extractListFromPayload(payload) {
        if (Array.isArray(payload)) {
            return payload;
        }
        if (!payload || typeof payload !== 'object') {
            return [];
        }
        const root = payload;
        const directCandidates = ['data', 'items', 'results', 'rows'];
        for (const key of directCandidates) {
            const value = root[key];
            if (Array.isArray(value)) {
                return value;
            }
        }
        if (root.data && typeof root.data === 'object') {
            const dataObj = root.data;
            for (const key of directCandidates) {
                const value = dataObj[key];
                if (Array.isArray(value)) {
                    return value;
                }
            }
        }
        return [];
    }
    toProvinceItem(value) {
        if (!value || typeof value !== 'object') {
            return null;
        }
        const row = value;
        const id_propinsi = this.asString(row.id_propinsi) ||
            this.asString(row.province_id) ||
            this.asString(row.id);
        const nama_propinsi = this.asString(row.nama_propinsi) ||
            this.asString(row.province) ||
            this.asString(row.name);
        if (!id_propinsi || !nama_propinsi) {
            return null;
        }
        const refNegaraRaw = this.asRecord(row.ref_negara);
        return {
            id_propinsi,
            id_negara: this.asNullableString(row.id_negara),
            kode_propinsi: this.asNullableString(row.kode_propinsi) ||
                this.asNullableString(row.code),
            nama_propinsi: this.cleanText(nama_propinsi),
            ref_negara: refNegaraRaw
                ? {
                    id_negara: this.asString(refNegaraRaw.id_negara),
                    kode_negara: this.asNullableString(refNegaraRaw.kode_negara),
                    nama_negara: this.asNullableString(refNegaraRaw.nama_negara),
                }
                : null,
        };
    }
    toCityItem(value) {
        if (!value || typeof value !== 'object') {
            return null;
        }
        const row = value;
        const id_kabupaten = this.asString(row.id_kabupaten) ||
            this.asString(row.city_id) ||
            this.asString(row.id);
        const nama_kabupaten = this.asString(row.nama_kabupaten) ||
            this.asString(row.city) ||
            this.asString(row.name);
        if (!id_kabupaten || !nama_kabupaten) {
            return null;
        }
        const refPropinsiRaw = this.asRecord(row.ref_propinsi);
        return {
            id_kabupaten,
            id_propinsi: this.asNullableString(row.id_propinsi) ||
                this.asNullableString(row.province_id) ||
                this.asNullableString(row.provinceId),
            kode_kabupaten: this.asNullableString(row.kode_kabupaten) ||
                this.asNullableString(row.code),
            nama_kabupaten: this.cleanText(nama_kabupaten),
            ref_propinsi: refPropinsiRaw
                ? {
                    id_propinsi: this.asString(refPropinsiRaw.id_propinsi),
                    id_negara: this.asNullableString(refPropinsiRaw.id_negara) ||
                        this.asNullableString(refPropinsiRaw.country_id),
                    kode_propinsi: this.asNullableString(refPropinsiRaw.kode_propinsi),
                    nama_propinsi: this.asNullableString(refPropinsiRaw.nama_propinsi),
                }
                : null,
        };
    }
    toCompanyItem(value) {
        if (!value || typeof value !== 'object') {
            return null;
        }
        const row = value;
        const id_perusahaan = this.asString(row.id_perusahaan) ||
            this.asString(row.company_id) ||
            this.asString(row.id);
        const nama_perusahaan = this.asString(row.nama_perusahaan) ||
            this.asString(row.company) ||
            this.asString(row.name);
        if (!id_perusahaan || !nama_perusahaan) {
            return null;
        }
        const refJumlahPegawaiRaw = this.asRecord(row.ref_jumlah_pegawai);
        const cityRaw = this.asRecord(row.city);
        return {
            id_perusahaan,
            id_desa: this.asNullableString(row.id_desa),
            nama_perusahaan: this.cleanText(nama_perusahaan),
            deskripsi_perusahaan: this.asNullableString(row.deskripsi_perusahaan) ||
                this.asNullableString(row.description),
            alamat: this.asNullableString(row.alamat) ||
                this.asNullableString(row.address),
            logo: this.asNullableString(row.logo) ||
                this.asNullableString(row.logo_url) ||
                this.asNullableString(row.logoUrl),
            banner: this.asNullableString(row.banner),
            created_at: this.asNullableString(row.created_at) ||
                this.asNullableString(row.createdAt),
            updated_at: this.asNullableString(row.updated_at) ||
                this.asNullableString(row.updatedAt),
            email: this.asNullableString(row.email),
            telepon: this.asNullableString(row.telepon) || this.asNullableString(row.phone),
            kode_sektor_usaha: this.asNullableString(row.kode_sektor_usaha),
            nama_sektor_usaha: this.asNullableString(row.nama_sektor_usaha),
            kode_kabupaten: this.asNullableString(row.kode_kabupaten) ||
                this.asNullableString(cityRaw?.code) ||
                this.asNullableString(cityRaw?.id),
            nama_kabupaten: this.asNullableString(row.nama_kabupaten) ||
                this.asNullableString(cityRaw?.name),
            kode_provinsi: this.asNullableString(row.kode_provinsi),
            nama_provinsi: this.asNullableString(row.nama_provinsi) ||
                this.asNullableString(cityRaw?.provinceName),
            kode_pos: this.asNullableString(row.kode_pos),
            skala_usaha: this.asNullableString(row.skala_usaha) ||
                this.asNullableString(row.type),
            id_jumlah_pegawai: this.asNullableString(row.id_jumlah_pegawai),
            kode_wlkp: this.asNullableString(row.kode_wlkp),
            nib: this.asNullableString(row.nib),
            npwp: this.asNullableString(row.npwp),
            total_active_vacancies: this.asNullableNumber(row.total_active_vacancies) ??
                this.asNullableNumber(row.totalActiveVacancies),
            ref_jumlah_pegawai: refJumlahPegawaiRaw
                ? {
                    id_jumlah_pegawai: this.asString(refJumlahPegawaiRaw.id_jumlah_pegawai),
                    jumlah_pegawai: this.asNullableString(refJumlahPegawaiRaw.jumlah_pegawai),
                    norut: this.asNullableNumber(refJumlahPegawaiRaw.norut),
                }
                : null,
        };
    }
    parseJsonPayload(payload) {
        const rows = this.extractListFromPayload(payload);
        return rows
            .map((row) => this.toInternshipFromUnknown(row))
            .filter((item) => item !== null);
    }
    toInternshipFromUnknown(value) {
        if (!value || typeof value !== 'object') {
            return null;
        }
        const row = value;
        const organizer = this.asRecord(row.organizer);
        const city = this.asRecord(row.city);
        const studyProgram = this.asRecord(row.study_program) || this.asRecord(row.studyProgram);
        const hiringOrganization = this.asRecord(row.hiringOrganization);
        const id = this.asString(row.id) || undefined;
        const title = this.asString(row.position_name) ||
            this.asString(row.positionName) ||
            this.asString(row.title) ||
            this.asString(row.position);
        const company = this.asString(organizer?.name) ||
            this.asString(row.company) ||
            this.asString(hiringOrganization?.name) ||
            this.asString(row.companyName);
        const rawUrl = this.asString(row.url) ||
            this.asString(row.link) ||
            this.asString(row.applyUrl) ||
            this.asString(row.slug);
        const url = rawUrl
            ? this.toAbsoluteUrl(rawUrl)
            : id && title
                ? this.buildVacancyDetailUrl(title, id)
                : '';
        if (!title || !company || !url) {
            return null;
        }
        const location = this.asString(city?.name) ||
            this.asString(row.location) ||
            this.asString(row.city) ||
            this.asString(row.address) ||
            '';
        const educationLevels = Array.isArray(row.education_levels)
            ? row.education_levels
            : Array.isArray(row.educationLevels)
                ? row.educationLevels
                : [];
        const typeFromEducation = educationLevels
            .filter((v) => typeof v === 'string' && v.trim().length > 0)
            .join(', ');
        const type = this.asString(row.type) ||
            this.asString(row.employmentType) ||
            typeFromEducation ||
            this.asString(organizer?.organizable_type) ||
            this.asString(organizer?.organizableType) ||
            '';
        const postedAt = this.asString(row.published_at) ||
            this.asString(row.publishedAt) ||
            this.asString(row.created_at) ||
            this.asString(row.createdAt) ||
            this.asString(row.postedAt) ||
            this.asString(row.datePosted) ||
            undefined;
        const quantityNeeded = this.asNullableNumber(row.quantity_needed) ??
            this.asNullableNumber(row.quantityNeeded) ??
            undefined;
        const totalApplications = this.asNullableNumber(row.total_applications) ??
            this.asNullableNumber(row.totalApplications) ??
            undefined;
        const studyProgramName = this.asNullableString(studyProgram?.name) || undefined;
        return {
            id,
            title: this.cleanText(title),
            company: this.cleanText(company),
            location: this.cleanText(location) || undefined,
            type: this.cleanText(type) || undefined,
            url,
            postedAt,
            quantityNeeded,
            totalApplications,
            studyProgram: studyProgramName,
        };
    }
    buildVacancyDetailUrl(title, id) {
        const slug = title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        const pathSegment = slug ? `${slug}-${id}` : id;
        return `${this.baseUrl}/magang-nasional/lowongan/${pathSegment}`;
    }
    filterInternships(items, query) {
        const keyword = (query.keyword || '').trim().toLowerCase();
        const company = (query.company || '').trim().toLowerCase();
        return items.filter((item) => {
            const title = item.title.toLowerCase();
            const itemCompany = item.company.toLowerCase();
            const location = (item.location || '').toLowerCase();
            const studyProgram = (item.studyProgram || '').toLowerCase();
            const keywordMatch = !keyword ||
                title.includes(keyword) ||
                itemCompany.includes(keyword) ||
                location.includes(keyword) ||
                studyProgram.includes(keyword);
            const companyMatch = !company || itemCompany.includes(company);
            return keywordMatch && companyMatch;
        });
    }
    uniqueByUrl(items) {
        const map = new Map();
        for (const item of items) {
            if (!item.url) {
                continue;
            }
            const key = item.url.trim();
            if (!key) {
                continue;
            }
            if (!map.has(key)) {
                map.set(key, item);
            }
        }
        return Array.from(map.values());
    }
    normalizeLimit(limit) {
        if (!limit || Number.isNaN(Number(limit))) {
            return 20;
        }
        return Math.max(1, Math.min(Number(limit), 100));
    }
    normalizePage(page) {
        if (!page || Number.isNaN(Number(page))) {
            return 1;
        }
        return Math.max(1, Math.floor(Number(page)));
    }
    cleanText(input) {
        return input.replace(/\s+/g, ' ').trim();
    }
    tryParseJson(raw) {
        try {
            return JSON.parse(raw);
        }
        catch {
            return null;
        }
    }
    asString(value) {
        return typeof value === 'string' ? value : '';
    }
    asNullableString(value) {
        if (typeof value === 'string') {
            const cleaned = this.cleanText(value);
            return cleaned || null;
        }
        if (typeof value === 'number' || typeof value === 'boolean') {
            return String(value);
        }
        return null;
    }
    asNullableNumber(value) {
        if (typeof value === 'number') {
            return Number.isFinite(value) ? value : null;
        }
        if (typeof value === 'string' && value.trim()) {
            const parsed = Number(value);
            return Number.isFinite(parsed) ? parsed : null;
        }
        return null;
    }
    asRecord(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return null;
        }
        return value;
    }
    toAbsoluteUrl(value) {
        if (!value) {
            return '';
        }
        if (/^https?:\/\//i.test(value)) {
            return value;
        }
        if (value.startsWith('/')) {
            return `${this.baseUrl}${value}`;
        }
        return `${this.baseUrl}/${value}`;
    }
    async safeFetch(url, extraHeaders) {
        const cookie = process.env.MAGANG_HUB_COOKIE?.trim();
        const headers = {
            'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
            accept: 'application/json, text/html;q=0.9,*/*;q=0.8',
            'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
            ...extraHeaders,
        };
        if (cookie) {
            headers.cookie = cookie;
        }
        try {
            return await fetch(url, { headers });
        }
        catch {
            return new Response(null, { status: 503 });
        }
    }
};
exports.ScraperService = ScraperService;
exports.ScraperService = ScraperService = __decorate([
    (0, common_1.Injectable)()
], ScraperService);
//# sourceMappingURL=scraper.service.js.map