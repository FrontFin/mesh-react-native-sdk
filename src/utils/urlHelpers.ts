const decodeQueryComponent = (value: string) => {
  const withSpaces = value.replace(/\+/g, ' ');
  try {
    return decodeURIComponent(withSpaces);
  } catch {
    return withSpaces;
  }
};

const splitFragment = (url: string) => {
  const hash = url.indexOf('#');
  return hash === -1
    ? { beforeFragment: url, fragment: '' }
    : { beforeFragment: url.slice(0, hash), fragment: url.slice(hash) };
};

// Inserted before any fragment, so Link still sees the param.
export const addURLParam = (url: string, param: string, value: string) => {
  if (!param.length) {
    return url;
  }
  const { beforeFragment, fragment } = splitFragment(url);
  const separator = beforeFragment.includes('?') ? '&' : '?';
  const pair = value.length ? `${param}=${value}` : param;
  return `${beforeFragment}${separator}${pair}${fragment}`;
};

// The raw `key=value` parts of the query; a bare `?` has none.
const queryPairs = (url: string) => {
  const { beforeFragment } = splitFragment(url);
  const queryStart = beforeFragment.indexOf('?');
  const query = queryStart === -1 ? '' : beforeFragment.slice(queryStart + 1);
  return query ? query.split('&') : [];
};

const pairKey = (pair: string) => {
  const separator = pair.indexOf('=');
  return decodeQueryComponent(separator === -1 ? pair : pair.slice(0, separator));
};

// First value of `param`, like URLSearchParams.get (urlSearchParams skips repeated keys).
export const getFirstURLParam = (url: string, param: string) => {
  const pair = queryPairs(url).find((p) => pairKey(p) === param);
  if (pair === undefined) return undefined;
  const separator = pair.indexOf('=');
  return separator === -1 ? '' : decodeQueryComponent(pair.slice(separator + 1));
};

// Replaces every `params` key with its new value, added before any fragment.
// The rest of the URL stays byte for byte.
export const setURLParams = (url: string, params: Record<string, string>) => {
  const { beforeFragment, fragment } = splitFragment(url);
  const queryStart = beforeFragment.indexOf('?');
  const base =
    queryStart === -1 ? beforeFragment : beforeFragment.slice(0, queryStart);
  const kept = queryPairs(url).filter(
    (p) => !Object.prototype.hasOwnProperty.call(params, pairKey(p))
  );
  const added = Object.entries(params).map(
    ([key, value]) => `${key}=${encodeURIComponent(value)}`
  );
  const pairs = [...kept, ...added];
  return `${base}${pairs.length ? `?${pairs.join('&')}` : ''}${fragment}`;
};
