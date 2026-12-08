import { ScraperService } from './scraper.service';
export declare class ScraperController {
    private readonly scraperService;
    constructor(scraperService: ScraperService);
    getInternships(keyword?: string, company?: string, limit?: string, page?: string): Promise<import("./scraper.types").ScrapeInternshipsResult>;
    getCompanies(keyword?: string, order_direction?: string, page?: string, limit?: string, per_page?: string): Promise<import("./scraper.service").CompanyApiResult>;
    getProvinces(keyword?: string, order_by?: string, order_direction?: string, page?: string, limit?: string, per_page?: string): Promise<import("./scraper.service").RegionApiResult<import("./scraper.service").ProvinceApiItem>>;
    getCities(keyword?: string, order_by?: string, order_direction?: string, page?: string, limit?: string, per_page?: string): Promise<import("./scraper.service").RegionApiResult<import("./scraper.service").CityApiItem>>;
}
