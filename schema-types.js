/* Schema types — the data behind the "any type" generator.
 *
 * One entry per type: the fields, which are required by schema.org and by
 * Google's rich-result documentation, and how each answer turns into JSON.
 * The form renderer in anytype.js builds the whole UI from this list, so
 * adding a type here is the only change needed.
 *
 * field.shape:
 *   text | textarea | url | date | number | select
 *   lines      → textarea, one entry per line, becomes an array
 *   steps      → lines, each becomes {"@type":"HowToStep","text":…}
 *   supplies   → lines, each becomes {"@type":"HowToSupply","name":…}
 *   breadcrumb → lines of "Name | URL", become ListItem with position
 *   faqs       → lines of "Question | Answer", become Question/Answer
 *   sameAs     → lines, becomes an array of URLs
 *   dot in the key ("author.name") nests the value.
 */
(function (global) {
  'use strict';

  var AVAILABILITY = [
    ['InStock', 'In stock'], ['OutOfStock', 'Out of stock'], ['PreOrder', 'Pre-order'],
    ['BackOrder', 'Back order'], ['LimitedAvailability', 'Limited availability'],
    ['SoldOut', 'Sold out'], ['OnlineOnly', 'Online only'], ['InStoreOnly', 'In store only']
  ];
  var EMPLOYMENT = [
    ['FULL_TIME', 'Full time'], ['PART_TIME', 'Part time'], ['CONTRACTOR', 'Contractor'],
    ['TEMPORARY', 'Temporary'], ['INTERN', 'Intern'], ['VOLUNTEER', 'Volunteer'], ['PER_DIEM', 'Per diem'], ['OTHER', 'Other']
  ];
  var EVENT_STATUS = [
    ['https://schema.org/EventScheduled', 'Scheduled'],
    ['https://schema.org/EventCancelled', 'Cancelled'],
    ['https://schema.org/EventPostponed', 'Postponed'],
    ['https://schema.org/EventMovedOnline', 'Moved online']
  ];

  function commonArticle(extra) {
    var fields = [
      { key: 'headline', label: 'Headline', shape: 'text', required: true, hint: 'The visible headline, under 110 characters.' },
      { key: 'description', label: 'Description', shape: 'textarea', hint: 'One or two sentences a reader (or an AI answer) can quote.' },
      { key: 'author.name', label: 'Author name', shape: 'text', required: true },
      { key: 'author.url', label: 'Author profile URL', shape: 'url' },
      { key: 'datePublished', label: 'Published', shape: 'date', required: true },
      { key: 'dateModified', label: 'Last modified', shape: 'date' },
      { key: 'image', label: 'Image URL', shape: 'url', warn: true, hint: 'Google asks for at least one image for article results to be eligible.' },
      { key: 'publisher.name', label: 'Publisher name', shape: 'text', required: true },
      { key: 'publisher.logo.url', label: 'Publisher logo URL', shape: 'url', warn: true },
      { key: 'mainEntityOfPage', label: 'Page URL', shape: 'url' }
    ];
    return (extra || []).concat(fields);
  }

  var TYPES = [
    {
      id: 'Article', label: 'Article', group: 'Content',
      hint: 'A news or feature article. Google reads the author and the dates from it.',
      fields: commonArticle([{ key: 'articleSection', label: 'Section', shape: 'text' }])
    },
    {
      id: 'NewsArticle', label: 'NewsArticle', group: 'Content',
      hint: 'Like Article, but for reporting. Same fields; the type is what changes.',
      fields: commonArticle([{ key: 'dateline', label: 'Dateline', shape: 'text', hint: 'e.g. INCHEON, South Korea' }])
    },
    {
      id: 'BlogPosting', label: 'BlogPosting', group: 'Content',
      hint: 'A post on a blog. Article fields, blog-shaped.',
      fields: commonArticle([{ key: 'isPartOf.name', label: 'Blog name', shape: 'text' }])
    },
    {
      id: 'Breadcrumb', label: 'BreadcrumbList', group: 'Navigation',
      hint: 'The path from the home page to this page. One line per level: Name | URL',
      fields: [
        { key: 'items', label: 'Levels', shape: 'breadcrumb', required: true, rows: 4,
          placeholder: 'Home | https://yourstore.com/\nShoes | https://yourstore.com/shoes/\nMerino Beanie | https://yourstore.com/shoes/merino-beanie' }
      ]
    },
    {
      id: 'Event', label: 'Event', group: 'Content',
      hint: 'A dated happening with a place. Times must include a timezone.',
      fields: [
        { key: 'name', label: 'Event name', shape: 'text', required: true },
        { key: 'startDate', label: 'Starts', shape: 'text', required: true, placeholder: '2027-03-14T19:00:00+09:00' },
        { key: 'endDate', label: 'Ends', shape: 'text', placeholder: '2027-03-14T21:30:00+09:00' },
        { key: 'eventStatus', label: 'Status', shape: 'select', options: EVENT_STATUS },
        { key: 'location.name', label: 'Venue', shape: 'text', required: true },
        { key: 'location.address.streetAddress', label: 'Street', shape: 'text' },
        { key: 'location.address.addressLocality', label: 'City', shape: 'text' },
        { key: 'location.address.addressRegion', label: 'Region / state', shape: 'text' },
        { key: 'location.address.postalCode', label: 'Postal code', shape: 'text' },
        { key: 'location.address.addressCountry', label: 'Country', shape: 'text', placeholder: 'KR' },
        { key: 'offers.price', label: 'Ticket price', shape: 'number' },
        { key: 'offers.priceCurrency', label: 'Currency', shape: 'text', placeholder: 'KRW' },
        { key: 'offers.url', label: 'Ticket URL', shape: 'url' },
        { key: 'description', label: 'Description', shape: 'textarea' },
        { key: 'image', label: 'Image URL', shape: 'url' }
      ]
    },
    {
      id: 'FAQ', label: 'FAQPage', group: 'Content',
      hint: 'Question and answer pairs. One line per pair: Question | Answer',
      fields: [
        { key: 'faqs', label: 'Questions', shape: 'faqs', required: true, rows: 5,
          placeholder: 'How long does delivery take? | 2-3 business days in Korea, 7-10 days worldwide.\nCan I return it? | Yes, within 30 days, unopened.' }
      ]
    },
    {
      id: 'HowTo', label: 'HowTo', group: 'Content',
      hint: 'A procedure with ordered steps. AI assistants quote this shape.',
      fields: [
        { key: 'name', label: 'Task name', shape: 'text', required: true },
        { key: 'description', label: 'Description', shape: 'textarea' },
        { key: 'totalTime', label: 'Total time', shape: 'text', placeholder: 'PT45M', hint: 'ISO 8601 duration: PT45M is 45 minutes.' },
        { key: 'supplies', label: 'Supplies (one per line)', shape: 'supplies', rows: 3 },
        { key: 'steps', label: 'Steps (one per line)', shape: 'steps', required: true, rows: 5 },
        { key: 'image', label: 'Image URL', shape: 'url' }
      ]
    },
    {
      id: 'JobPosting', label: 'JobPosting', group: 'Content',
      hint: 'A job listing. Google requires the dates and the hiring organisation.',
      fields: [
        { key: 'title', label: 'Job title', shape: 'text', required: true },
        { key: 'description', label: 'Description (HTML allowed)', shape: 'textarea', required: true },
        { key: 'datePosted', label: 'Posted', shape: 'date', required: true },
        { key: 'validThrough', label: 'Valid through', shape: 'date' },
        { key: 'employmentType', label: 'Employment type', shape: 'select', options: EMPLOYMENT },
        { key: 'hiringOrganization.name', label: 'Hiring organisation', shape: 'text', required: true },
        { key: 'hiringOrganization.sameAs', label: 'Organisation URL', shape: 'url' },
        { key: 'jobLocation.address.addressLocality', label: 'City', shape: 'text' },
        { key: 'jobLocation.address.addressRegion', label: 'Region / state', shape: 'text' },
        { key: 'jobLocation.address.addressCountry', label: 'Country', shape: 'text' },
        { key: 'baseSalary.value.value', label: 'Salary amount', shape: 'number' },
        { key: 'baseSalary.currency', label: 'Salary currency', shape: 'text', placeholder: 'KRW' },
        { key: 'baseSalary.value.unitText', label: 'Salary unit', shape: 'select', options: [['YEAR', 'Per year'], ['MONTH', 'Per month'], ['HOUR', 'Per hour']] }
      ]
    },
    {
      id: 'LocalBusiness', label: 'LocalBusiness', group: 'Local',
      hint: 'A physical shop or service. The address and phone are what the map result reads.',
      fields: [
        { key: 'name', label: 'Business name', shape: 'text', required: true },
        { key: 'address.streetAddress', label: 'Street', shape: 'text', required: true },
        { key: 'address.addressLocality', label: 'City', shape: 'text', required: true },
        { key: 'address.addressRegion', label: 'Region / state', shape: 'text' },
        { key: 'address.postalCode', label: 'Postal code', shape: 'text' },
        { key: 'address.addressCountry', label: 'Country', shape: 'text', placeholder: 'KR' },
        { key: 'telephone', label: 'Phone', shape: 'text', placeholder: '+82-32-000-0000' },
        { key: 'openingHours', label: 'Opening hours', shape: 'text', placeholder: 'Mo-Fr 09:00-18:00' },
        { key: 'url', label: 'Website', shape: 'url' },
        { key: 'priceRange', label: 'Price range', shape: 'text', placeholder: '₩₩' },
        { key: 'geo.latitude', label: 'Latitude', shape: 'number' },
        { key: 'geo.longitude', label: 'Longitude', shape: 'number' }
      ]
    },
    {
      id: 'Organization', label: 'Organization', group: 'Identity',
      hint: 'Who is behind the site. The one block every page can carry.',
      fields: [
        { key: 'name', label: 'Name', shape: 'text', required: true },
        { key: 'url', label: 'Website', shape: 'url', required: true },
        { key: 'logo', label: 'Logo URL', shape: 'url', warn: true },
        { key: 'description', label: 'Description', shape: 'textarea' },
        { key: 'sameAs', label: 'Profiles (one URL per line)', shape: 'sameAs', rows: 3 },
        { key: 'contactPoint.email', label: 'Contact email', shape: 'text' },
        { key: 'contactPoint.telephone', label: 'Contact phone', shape: 'text' }
      ]
    },
    {
      id: 'Person', label: 'Person', group: 'Identity',
      hint: 'An author or founder page. Pairs with Article author markup.',
      fields: [
        { key: 'name', label: 'Name', shape: 'text', required: true },
        { key: 'jobTitle', label: 'Job title', shape: 'text' },
        { key: 'url', label: 'Profile URL', shape: 'url' },
        { key: 'sameAs', label: 'Other profiles (one URL per line)', shape: 'sameAs', rows: 3 },
        { key: 'worksFor.name', label: 'Works for', shape: 'text' },
        { key: 'alumniOf.name', label: 'Alma mater', shape: 'text' },
        { key: 'knowsAbout', label: 'Expertise (one per line)', shape: 'lines', rows: 3 }
      ]
    },
    {
      id: 'Product', label: 'Product + Offer', group: 'Commerce',
      hint: 'The merchandise block: price, availability, brand, rating.',
      fields: [
        { key: 'name', label: 'Product name', shape: 'text', required: true },
        { key: 'description', label: 'Description', shape: 'textarea', required: true },
        { key: 'brand.name', label: 'Brand', shape: 'text' },
        { key: 'sku', label: 'SKU', shape: 'text' },
        { key: 'image', label: 'Image URL', shape: 'url', warn: true },
        { key: 'url', label: 'Product page URL', shape: 'url' },
        { key: 'offers.price', label: 'Price', shape: 'number', required: true },
        { key: 'offers.priceCurrency', label: 'Currency', shape: 'text', required: true, placeholder: 'USD' },
        { key: 'offers.availability', label: 'Availability', shape: 'select', options: AVAILABILITY },
        { key: 'offers.priceValidUntil', label: 'Price valid until', shape: 'date' },
        { key: 'aggregateRating.ratingValue', label: 'Rating', shape: 'number' },
        { key: 'aggregateRating.reviewCount', label: 'Review count', shape: 'number' }
      ]
    },
    {
      id: 'Recipe', label: 'Recipe', group: 'Content',
      hint: 'A recipe with ingredients, ordered steps and timings.',
      fields: [
        { key: 'name', label: 'Recipe name', shape: 'text', required: true },
        { key: 'description', label: 'Description', shape: 'textarea' },
        { key: 'author.name', label: 'Author', shape: 'text' },
        { key: 'datePublished', label: 'Published', shape: 'date' },
        { key: 'prepTime', label: 'Prep time', shape: 'text', placeholder: 'PT15M' },
        { key: 'cookTime', label: 'Cook time', shape: 'text', placeholder: 'PT30M' },
        { key: 'totalTime', label: 'Total time', shape: 'text', placeholder: 'PT45M' },
        { key: 'recipeYield', label: 'Yield', shape: 'text', placeholder: '4 servings' },
        { key: 'recipeCategory', label: 'Category', shape: 'text', placeholder: 'Dinner' },
        { key: 'recipeCuisine', label: 'Cuisine', shape: 'text', placeholder: 'Korean' },
        { key: 'recipeIngredient', label: 'Ingredients (one per line)', shape: 'lines', required: true, rows: 5 },
        { key: 'recipeInstructions', label: 'Steps (one per line)', shape: 'steps', required: true, rows: 5 },
        { key: 'image', label: 'Image URL', shape: 'url' }
      ]
    },
    {
      id: 'VideoObject', label: 'VideoObject', group: 'Content',
      hint: 'A video on the page. Thumbnail and upload date are both required.',
      fields: [
        { key: 'name', label: 'Title', shape: 'text', required: true },
        { key: 'description', label: 'Description', shape: 'textarea', required: true },
        { key: 'thumbnailUrl', label: 'Thumbnail URL', shape: 'url', required: true },
        { key: 'uploadDate', label: 'Upload date', shape: 'date', required: true },
        { key: 'duration', label: 'Duration', shape: 'text', placeholder: 'PT8M20S' },
        { key: 'contentUrl', label: 'Video file URL', shape: 'url' },
        { key: 'embedUrl', label: 'Embed URL', shape: 'url' },
        { key: 'publisher.name', label: 'Publisher', shape: 'text' }
      ]
    },
    {
      id: 'WebSite', label: 'WebSite', group: 'Identity',
      hint: 'The site itself, with the search action that lets a sitelink search box appear.',
      fields: [
        { key: 'name', label: 'Site name', shape: 'text', required: true },
        { key: 'url', label: 'Site URL', shape: 'url', required: true },
        { key: 'description', label: 'Description', shape: 'textarea' },
        { key: 'inLanguage', label: 'Language', shape: 'text', placeholder: 'en' },
        { key: 'potentialAction.target', label: 'Search URL template', shape: 'text', placeholder: 'https://yourstore.com/search?q={search_term_string}' }
      ]
    }
  ];

  /* What Google's documentation calls required per type — used by the audit to
   * say which pasted block is missing something, independent of the form. */
  var GOOGLE_REQUIRED = {
    Article: ['headline', 'author', 'datePublished', 'image'],
    NewsArticle: ['headline', 'author', 'datePublished', 'image'],
    BlogPosting: ['headline', 'author', 'datePublished', 'image'],
    BreadcrumbList: ['itemListElement'],
    Event: ['name', 'startDate', 'location'],
    FAQPage: ['mainEntity'],
    HowTo: ['name', 'step'],
    JobPosting: ['title', 'description', 'datePosted', 'hiringOrganization', 'jobLocation'],
    LocalBusiness: ['name', 'address'],
    Organization: ['name', 'url'],
    Person: ['name'],
    Product: ['name'],
    Recipe: ['name', 'recipeIngredient', 'recipeInstructions'],
    VideoObject: ['name', 'description', 'thumbnailUrl', 'uploadDate'],
    WebSite: ['name', 'url']
  };

  global.STAR_SCHEMA = { types: TYPES, googleRequired: GOOGLE_REQUIRED, availability: AVAILABILITY };
})(typeof window !== 'undefined' ? window : globalThis);
