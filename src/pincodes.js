// Which state a pincode is in, for delivery charges (see delivery.js).
//
// Three digits stand for every pincode that starts with them; six digits are for the few
// places where a state border runs through such a group, and win over the three digits.
// Made from the GeoNames postal code list for India (geonames.org, CC BY 4.0).
const STATES = {
  'Andaman & Nicobar Islands': '744',
  'Andhra Pradesh': '515-535',
  'Arunachal Pradesh': '790-792',
  Assam: '781-788',
  Bihar: '800-813 821 823-824 841-855 814131',
  Chandigarh: '160',
  Chhattisgarh: '490-497',
  'Dadra & Nagar Haveli and Daman & Diu': '362520 362540 362570 396210-396230 396240',
  Delhi: '110',
  Goa: '403',
  Gujarat: '360-396',
  Haryana: '121-136',
  'Himachal Pradesh': '171-177',
  'Jammu & Kashmir and Ladakh': '180-194',
  Jharkhand: '814-816 822 825-835 813208',
  Karnataka: '560-591',
  Kerala: '670-695',
  Lakshadweep: '682551-682559',
  'Madhya Pradesh': '450-488',
  Maharashtra: '400-402 410-445',
  Manipur: '795',
  Meghalaya: '793-794',
  Mizoram: '796',
  Nagaland: '797-798',
  Odisha: '751-770',
  Puducherry: '605001-605014 605104 605106 605110 605502 607402-607403 609601-609607 609609 673310',
  Punjab: '140-152 160055-160071 160103-160104',
  Rajasthan: '301-345',
  Sikkim: '737',
  'Tamil Nadu': '600-643',
  Telangana: '500-509',
  Tripura: '799',
  'Uttar Pradesh': '201-245 247 250-261 271-285 246701-246764 262001-262305 262406 262701-262908',
  Uttarakhand: '246 248-249 262-263 244712-244717 247656-247661 247663-247668 247670-247671',
  'West Bengal': '700-736 741-743',
};

const ranges = Object.entries(STATES).flatMap(([state, list]) => list.split(' ').map((part) => {
  const [from, to = from] = part.split('-');
  return { state, from, to };
}));
const find = (code) => ranges.find((r) => r.from.length === code.length && r.from <= code && code <= r.to)?.state ?? null;

/** The state a 6-digit pincode is in, or null if the list does not know it (army post offices, for example). */
export const stateOf = (pincode) => find(pincode) ?? find(pincode.slice(0, 3));
