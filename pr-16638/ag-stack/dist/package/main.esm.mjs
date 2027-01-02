// packages/ag-stack/src/constants/keyCode.ts
var KeyCode = {
  BACKSPACE: "Backspace",
  TAB: "Tab",
  ENTER: "Enter",
  ESCAPE: "Escape",
  SPACE: " ",
  LEFT: "ArrowLeft",
  UP: "ArrowUp",
  RIGHT: "ArrowRight",
  DOWN: "ArrowDown",
  DELETE: "Delete",
  F2: "F2",
  PAGE_UP: "PageUp",
  PAGE_DOWN: "PageDown",
  PAGE_HOME: "Home",
  PAGE_END: "End",
  // these should be used with `event.code` instead of `event.key`
  // as `event.key` changes when non-latin keyboards are used
  A: "KeyA",
  C: "KeyC",
  D: "KeyD",
  V: "KeyV",
  X: "KeyX",
  Y: "KeyY",
  Z: "KeyZ"
};
var A_KEYCODE = 65;
var C_KEYCODE = 67;
var V_KEYCODE = 86;
var D_KEYCODE = 68;
var Z_KEYCODE = 90;
var Y_KEYCODE = 89;
function _normaliseQwertyAzerty(keyboardEvent) {
  const { keyCode } = keyboardEvent;
  let code;
  switch (keyCode) {
    case A_KEYCODE:
      code = KeyCode.A;
      break;
    case C_KEYCODE:
      code = KeyCode.C;
      break;
    case V_KEYCODE:
      code = KeyCode.V;
      break;
    case D_KEYCODE:
      code = KeyCode.D;
      break;
    case Z_KEYCODE:
      code = KeyCode.Z;
      break;
    case Y_KEYCODE:
      code = KeyCode.Y;
      break;
    default:
      code = keyboardEvent.code;
  }
  return code;
}

// packages/ag-stack/src/fastTestTimings.ts
var FAST_TEST_TIMINGS = false;

// packages/ag-stack/src/utils/generic.ts
var hasOwnProperty = Object.prototype.hasOwnProperty;
function _hasOwn(obj, key) {
  return key !== "__proto__" && hasOwnProperty.call(obj, key);
}
function _getOwn(table, key) {
  return table != null && _hasOwn(table, key) ? table[key] : void 0;
}
var _makeNull = (value) => {
  if (value == null || value === "") {
    return null;
  }
  return value;
};
function _exists(value) {
  return value != null && value !== "";
}
function _missing(value) {
  return !_exists(value);
}
var _toStringOrNull = (value) => {
  return value != null && typeof value.toString === "function" ? value.toString() : null;
};
var _jsonEquals = (val1, val2) => {
  const val1Json = val1 ? JSON.stringify(val1) : null;
  const val2Json = val2 ? JSON.stringify(val2) : null;
  return val1Json === val2Json;
};
var _defaultComparator = (valueA, valueB, stringComparator) => {
  if (typeof valueA === "object" && valueA !== null && typeof valueA.toNumber === "function") {
    valueA = valueA.toNumber();
  }
  if (typeof valueB === "object" && valueB !== null && typeof valueB.toNumber === "function") {
    valueB = valueB.toNumber();
  }
  if (valueA == null) {
    return valueB == null ? 0 : -1;
  }
  if (valueB == null) {
    return 1;
  }
  if (!stringComparator || typeof valueA !== "string" || typeof valueB !== "string") {
    if (valueA > valueB) {
      return 1;
    }
    if (valueA < valueB) {
      return -1;
    }
    if (Number.isNaN(valueA)) {
      return Number.isNaN(valueB) ? 0 : 1;
    }
    return Number.isNaN(valueB) ? -1 : 0;
  }
  return stringComparator(valueA, valueB);
};

// packages/ag-stack/src/utils/document.ts
function _getRootNode(beans) {
  return beans.eRootDiv.getRootNode();
}
function _getElementRootNode(element) {
  return element.getRootNode();
}
function _getShadowHost(root) {
  return root?.nodeType === Node.DOCUMENT_FRAGMENT_NODE ? root.host : void 0;
}
function _getParentElementOrShadowHost(element) {
  return element.parentElement ?? _getShadowHost(element.parentNode) ?? null;
}
function _getActiveDomElement(beans) {
  let root = _getRootNode(beans);
  let active = root.activeElement;
  let host = _getShadowHost(root);
  while (!active && host) {
    root = host.getRootNode();
    active = root.activeElement;
    host = _getShadowHost(root);
  }
  return active ?? null;
}
function _getDeepActiveElement(beans) {
  let active = _getActiveDomElement(beans);
  let inner = active?.shadowRoot?.activeElement;
  while (inner) {
    active = inner;
    inner = inner.shadowRoot?.activeElement;
  }
  return active;
}
function _getDocument(beans) {
  const { gos, eRootDiv } = beans;
  let result = null;
  const optionsGetDocument = gos.get("getDocument");
  if (optionsGetDocument && _exists(optionsGetDocument)) {
    result = optionsGetDocument();
  } else if (eRootDiv) {
    result = eRootDiv.ownerDocument;
  }
  if (result && _exists(result)) {
    return result;
  }
  return document;
}
function _isNothingFocused(beans, activeEl = _getActiveDomElement(beans)) {
  let node = beans.eRootDiv;
  while (activeEl && node && !activeEl.contains(node)) {
    node = _getShadowHost(node.getRootNode());
  }
  return !activeEl || node != null;
}
function _getWindow(beans) {
  const eDocument = _getDocument(beans);
  return eDocument.defaultView || window;
}
function _getPageBody(beans) {
  let rootNode = null;
  let targetEl;
  try {
    rootNode = _getDocument(beans).fullscreenElement;
  } catch {
  } finally {
    if (!rootNode) {
      rootNode = _getRootNode(beans);
    }
    const body = rootNode.querySelector("body");
    if (body) {
      targetEl = body;
    } else if (rootNode instanceof ShadowRoot) {
      targetEl = rootNode;
    } else if (rootNode instanceof Document) {
      targetEl = rootNode?.documentElement;
    } else {
      targetEl = rootNode;
    }
  }
  return targetEl;
}
function _getBodyWidth(beans) {
  const body = _getPageBody(beans);
  return body?.clientWidth ?? (window.innerWidth || -1);
}
function _getBodyHeight(beans) {
  const body = _getPageBody(beans);
  return body?.clientHeight ?? (window.innerHeight || -1);
}

// packages/ag-stack/src/utils/locale.ts
function defaultLocaleTextFunc(_key, defaultValue) {
  return defaultValue;
}
function _getLocaleTextFunc(localeSvc) {
  return localeSvc?.getLocaleTextFunc() ?? defaultLocaleTextFunc;
}
var LOCALE_TOKEN_REGEX = /\$\{(\w+)\}/g;
function _fillLocaleTokens(template, values) {
  const valuesByName = /* @__PURE__ */ new Map();
  const names = Object.keys(values);
  for (let i = 0, len = names.length; i < len; ++i) {
    valuesByName.set(names[i].toLowerCase(), values[names[i]]);
  }
  return template.replace(LOCALE_TOKEN_REGEX, (match, name) => valuesByName.get(name.toLowerCase()) ?? match);
}
function _getLocaleTokenTemplate(localeTextFunc, key, defaultTemplate, values) {
  return localeTextFunc(key, defaultTemplate, Object.values(values));
}
function _translateTokens(localeTextFunc, key, defaultTemplate, values) {
  return _fillLocaleTokens(_getLocaleTokenTemplate(localeTextFunc, key, defaultTemplate, values), values);
}
function _translate(bean, localeValues, key, variableValues) {
  const defaultValue = localeValues[key];
  const localeTextFunc = bean.getLocaleTextFunc();
  if (variableValues == null || Array.isArray(variableValues)) {
    return localeTextFunc(
      key,
      typeof defaultValue === "function" ? defaultValue(variableValues) : defaultValue,
      variableValues
    );
  }
  const defaultTemplate = typeof defaultValue === "function" ? defaultValue(Object.values(variableValues)) : defaultValue;
  return _translateTokens(localeTextFunc, key, defaultTemplate, variableValues);
}
function _getLocaleTextFromFunc(getLocaleText) {
  return (key, defaultValue, variableValues) => {
    return getLocaleText({
      key,
      defaultValue,
      variableValues
    });
  };
}
function _getLocaleTextFromMap(localeText) {
  return (key, defaultValue, variableValues) => {
    let localisedText = _getOwn(localeText, key);
    if (localisedText && variableValues?.length) {
      let found = 0;
      while (true) {
        if (found >= variableValues.length) {
          break;
        }
        const idx = localisedText.indexOf("${variable}");
        if (idx === -1) {
          break;
        }
        localisedText = localisedText.replace("${variable}", variableValues[found++]);
      }
    }
    return localisedText ?? defaultValue;
  };
}

// packages/ag-stack/src/utils/aria.ts
function _toggleAriaAttribute(element, attribute, value) {
  if (value == null || typeof value === "string" && value == "") {
    _removeAriaAttribute(element, attribute);
  } else {
    _setAriaAttribute(element, attribute, value);
  }
}
function _setAriaAttribute(element, attribute, value) {
  element.setAttribute(_ariaAttributeName(attribute), value.toString());
}
function _removeAriaAttribute(element, attribute) {
  element.removeAttribute(_ariaAttributeName(attribute));
}
function _ariaAttributeName(attribute) {
  return `aria-${attribute}`;
}
function _setAriaRole(element, role) {
  if (role) {
    element.setAttribute("role", role);
  } else {
    element.removeAttribute("role");
  }
}
function _getAriaPosInSet(element) {
  return Number.parseInt(element.getAttribute("aria-posinset"), 10);
}
function _getAriaLabel(element) {
  return element.getAttribute("aria-label");
}
function _getAriaDescribedBy(element) {
  return element.getAttribute("aria-describedby");
}
function _setAriaLabel(element, label) {
  _toggleAriaAttribute(element, "label", label);
}
function _setAriaLabelledBy(element, labelledBy) {
  _toggleAriaAttribute(element, "labelledby", labelledBy);
}
function _setAriaDescribedBy(element, describedby) {
  _toggleAriaAttribute(element, "describedby", describedby);
}
function _setAriaLive(element, live) {
  _toggleAriaAttribute(element, "live", live);
}
function _setAriaAtomic(element, atomic) {
  _toggleAriaAttribute(element, "atomic", atomic);
}
function _setAriaRelevant(element, relevant) {
  _toggleAriaAttribute(element, "relevant", relevant);
}
function _setAriaInvalid(element, invalid) {
  _toggleAriaAttribute(element, "invalid", invalid);
}
function _setAriaLevel(element, level) {
  _toggleAriaAttribute(element, "level", level);
}
function _setAriaDisabled(element, disabled) {
  _toggleAriaAttribute(element, "disabled", disabled);
}
function _setAriaReadOnly(element, readOnly) {
  _setAriaAttribute(element, "readonly", readOnly);
}
function _setAriaHidden(element, hidden) {
  _toggleAriaAttribute(element, "hidden", hidden);
}
function _setAriaActiveDescendant(element, descendantId) {
  _toggleAriaAttribute(element, "activedescendant", descendantId);
}
function _setAriaAutoComplete(element, autoComplete) {
  _setAriaAttribute(element, "autocomplete", autoComplete);
}
function _setAriaExpanded(element, expanded) {
  _setAriaAttribute(element, "expanded", expanded);
}
function _removeAriaExpanded(element) {
  _removeAriaAttribute(element, "expanded");
}
function _setAriaSetSize(element, setsize) {
  _setAriaAttribute(element, "setsize", setsize);
}
function _setAriaPosInSet(element, position) {
  _setAriaAttribute(element, "posinset", position);
}
function _setAriaMultiSelectable(element, multiSelectable) {
  _setAriaAttribute(element, "multiselectable", multiSelectable);
}
function _setAriaRowCount(element, rowCount) {
  _setAriaAttribute(element, "rowcount", rowCount);
}
function _setAriaRowIndex(element, rowIndex) {
  _setAriaAttribute(element, "rowindex", rowIndex);
}
function _setAriaRowSpan(element, spanCount) {
  _setAriaAttribute(element, "rowspan", spanCount);
}
function _setAriaColCount(element, colCount) {
  _setAriaAttribute(element, "colcount", colCount);
}
function _setAriaColIndex(element, colIndex) {
  _setAriaAttribute(element, "colindex", colIndex);
}
function _setAriaColSpan(element, colSpan) {
  _toggleAriaAttribute(element, "colspan", colSpan);
}
function _setAriaSort(element, sort) {
  _setAriaAttribute(element, "sort", sort);
}
function _removeAriaSort(element) {
  _removeAriaAttribute(element, "sort");
}
function _setAriaSelected(element, selected) {
  _toggleAriaAttribute(element, "selected", selected);
}
function _setAriaPressed(element, pressed) {
  _setAriaAttribute(element, "pressed", pressed);
}
function _setAriaChecked(element, checked) {
  _setAriaAttribute(element, "checked", checked === void 0 ? "mixed" : checked);
}
function _setAriaControls(controllerElement, controlledId) {
  _toggleAriaAttribute(controllerElement, "controls", controlledId);
}
function _setAriaControlsAndLabel(controllerElement, controlledElement) {
  _setAriaControls(controllerElement, controlledElement.id);
  _setAriaLabelledBy(controlledElement, controllerElement.id);
}
function _setAriaOwns(ownerElement, ownedId) {
  _toggleAriaAttribute(ownerElement, "owns", ownedId);
}
function _setAriaHasPopup(element, hasPopup) {
  _toggleAriaAttribute(element, "haspopup", hasPopup === false ? null : hasPopup);
}
function _getAriaCheckboxStateName(translate, state) {
  return state === void 0 ? translate("ariaIndeterminate", "indeterminate") : state === true ? translate("ariaChecked", "checked") : translate("ariaUnchecked", "unchecked");
}
function _getAriaLabelWithState(translate, label, state) {
  return _translateTokens(translate, "ariaLabelWithState", "${label} (${state})", { label, state });
}
function _setAriaOrientation(element, orientation) {
  if (orientation) {
    _setAriaAttribute(element, "orientation", orientation);
  } else {
    _removeAriaAttribute(element, "orientation");
  }
}

// packages/ag-stack/src/utils/array.ts
function _last(arr) {
  const len = arr?.length;
  return len ? arr[len - 1] : void 0;
}
function _areEqual(a, b, comparator) {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return a == null && b == null;
  }
  const len = a.length;
  if (len !== b.length) {
    return false;
  }
  if (comparator) {
    for (let i = 0; i < len; ++i) {
      const valueA = a[i];
      const valueB = b[i];
      if (valueA !== valueB && !comparator(valueA, valueB)) {
        return false;
      }
    }
    return true;
  }
  for (let i = 0; i < len; ++i) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}
function _reuseArrayIfEqual(prev, current) {
  if (!current) {
    return [];
  }
  const len = current.length;
  if (prev && prev !== current && prev.length === len) {
    for (let i = 0; i < len; ++i) {
      if (prev[i] !== current[i]) {
        return current.slice();
      }
    }
    return prev;
  }
  return current.slice();
}
function _removeFromArray(array, object) {
  const index = array.indexOf(object);
  if (index >= 0) {
    array.splice(index, 1);
  }
}
function _removeAllFromArray(array, elementsToRemove) {
  const len = array.length;
  const removeLen = elementsToRemove.length;
  if (!len || !removeLen) {
    return;
  }
  let j = 0;
  const removeSet = new Set(elementsToRemove);
  for (let i = 0; i < len; ++i) {
    const value = array[i];
    if (!removeSet.has(value)) {
      if (i !== j) {
        array[j] = value;
      }
      ++j;
    }
  }
  if (j < len) {
    array.length = j;
  }
}
function _moveInArray(array, objectsToMove, toIndex) {
  const objectsToMoveLen = objectsToMove.length;
  for (let i = 0; i < objectsToMoveLen; ++i) {
    _removeFromArray(array, objectsToMove[i]);
  }
  for (let i = objectsToMoveLen - 1; i >= 0; i--) {
    array.splice(toIndex, 0, objectsToMove[i]);
  }
}
function _flatten(arrays) {
  return [].concat.apply([], arrays);
}
function _symmetricDiff(a, b) {
  if (a === b) {
    return [];
  }
  const leftLen = a?.length;
  const rightLen = b?.length;
  if (!leftLen) {
    return b ? b.slice() : [];
  }
  if (!rightLen) {
    return a ? a.slice() : [];
  }
  const diff = new Set(a);
  for (let i = 0; i < rightLen; ++i) {
    const item = b[i];
    if (!diff.delete(item)) {
      diff.add(item);
    }
  }
  return Array.from(diff);
}
function _pushToMapArray(map, key, value) {
  const bucket = map.get(key);
  if (bucket === void 0) {
    map.set(key, [value]);
    return;
  }
  bucket.push(value);
}
function _indexMap(arr) {
  const map = /* @__PURE__ */ new Map();
  if (arr) {
    for (let i = 0, len = arr.length; i < len; ++i) {
      map.set(arr[i], i);
    }
  }
  return map;
}

// packages/ag-stack/src/utils/dom.ts
function _radioCssClass(element, elementClass, otherElementClass) {
  const parent = element.parentElement;
  let sibling = parent && parent.firstChild;
  while (sibling) {
    if (elementClass) {
      sibling.classList.toggle(elementClass, sibling === element);
    }
    if (otherElementClass) {
      sibling.classList.toggle(otherElementClass, sibling !== element);
    }
    sibling = sibling.nextSibling;
  }
}
var FORM_FIELD_SELECTOR = "input, select, button, textarea";
var FOCUSABLE_SELECTOR = `[tabindex], ${FORM_FIELD_SELECTOR}, [href]`;
var FOCUSABLE_EXCLUDE = "[disabled], .ag-disabled:not(.ag-button), .ag-disabled *, .ag-hidden, .ag-hidden *";
function _isFocusableFormField(element) {
  if (!element) {
    return false;
  }
  const isFocusable = element.matches(FORM_FIELD_SELECTOR);
  if (!isFocusable) {
    return false;
  }
  const isNotFocusable = element.matches(FOCUSABLE_EXCLUDE);
  if (isNotFocusable) {
    return false;
  }
  return _isVisible(element);
}
function _setDisplayed(element, displayed, options = {}) {
  const { skipAriaHidden } = options;
  element.classList.toggle("ag-hidden", !displayed);
  if (!skipAriaHidden) {
    _setAriaHidden(element, !displayed);
  }
}
function _setVisible(element, visible, options = {}) {
  const { skipAriaHidden } = options;
  element.classList.toggle("ag-invisible", !visible);
  if (!skipAriaHidden) {
    _setAriaHidden(element, !visible);
  }
}
function _setDisabled(element, disabled) {
  const attributeName = "disabled";
  const addOrRemoveDisabledAttribute = disabled ? (e) => e.setAttribute(attributeName, "") : (e) => e.removeAttribute(attributeName);
  addOrRemoveDisabledAttribute(element);
  const inputs = element.querySelectorAll("input") ?? [];
  for (const input of inputs) {
    addOrRemoveDisabledAttribute(input);
  }
}
function _isElementChildOfClass(element, cls, maxNest) {
  let counter = 0;
  while (element) {
    if (element.classList.contains(cls)) {
      return true;
    }
    element = element.parentElement;
    if (typeof maxNest == "number") {
      if (++counter > maxNest) {
        break;
      }
    } else if (element === maxNest) {
      break;
    }
  }
  return false;
}
var pf = (value) => Number.parseFloat(value) || 0;
function _getInnerHeight(el, style = window.getComputedStyle(el)) {
  const height = pf(style.height);
  if (style.boxSizing === "border-box") {
    return height - pf(style.paddingTop) - pf(style.paddingBottom) - pf(style.borderTopWidth) - pf(style.borderBottomWidth);
  }
  return height;
}
function _getInnerWidth(el, style = window.getComputedStyle(el)) {
  const width = pf(style.width);
  if (style.boxSizing === "border-box") {
    return width - pf(style.paddingLeft) - pf(style.paddingRight) - pf(style.borderLeftWidth) - pf(style.borderRightWidth);
  }
  return width;
}
function _getVerticalPaddingAndBorder(el) {
  const style = window.getComputedStyle(el);
  return pf(style.paddingTop) + pf(style.paddingBottom) + pf(style.borderTopWidth) + pf(style.borderBottomWidth);
}
function _getAbsoluteHeight(el) {
  const style = window.getComputedStyle(el);
  return Math.floor(pf(style.height) + pf(style.marginBottom) + pf(style.marginTop));
}
function _getAbsoluteWidth(el) {
  const style = window.getComputedStyle(el);
  return Math.floor(pf(style.width) + pf(style.marginLeft) + pf(style.marginRight));
}
function _getElementRectWithOffset(el) {
  const offsetElementRect = el.getBoundingClientRect();
  const style = window.getComputedStyle(el);
  return {
    top: offsetElementRect.top + pf(style.borderTopWidth),
    left: offsetElementRect.left + pf(style.borderLeftWidth),
    right: offsetElementRect.right + pf(style.borderRightWidth),
    bottom: offsetElementRect.bottom + pf(style.borderBottomWidth)
  };
}
function _getScrollLeft(element, rtl) {
  let scrollLeft = element.scrollLeft;
  if (rtl) {
    scrollLeft = Math.abs(scrollLeft);
  }
  return scrollLeft;
}
function _setScrollLeft(element, value, rtl) {
  if (rtl) {
    value *= -1;
  }
  element.scrollLeft = value;
}
function _clearElement(el) {
  while (el?.firstChild) {
    el.firstChild.remove();
  }
}
function _removeFromParent(node) {
  if (node?.parentNode) {
    node.remove();
  }
}
function _isInDOM(element) {
  return !!element.offsetParent;
}
function _isVisible(element) {
  if (element.checkVisibility) {
    return element.checkVisibility({ checkVisibilityCSS: true });
  }
  const isHidden = !_isInDOM(element) || window.getComputedStyle(element).visibility !== "visible";
  return !isHidden;
}
function _loadTemplate(template) {
  const tempDiv = document.createElement("div");
  tempDiv.innerHTML = (template || "").trim();
  return tempDiv.firstChild;
}
function _ensureDomOrder(eContainer, eChild, eChildBefore) {
  if (eChildBefore?.nextSibling === eChild) {
    return;
  }
  if (!eContainer.firstChild) {
    eContainer.appendChild(eChild);
  } else if (eChildBefore) {
    if (eChildBefore.nextSibling) {
      eContainer.insertBefore(eChild, eChildBefore.nextSibling);
    } else {
      eContainer.appendChild(eChild);
    }
  } else if (eContainer.firstChild && eContainer.firstChild !== eChild) {
    eContainer.prepend(eChild);
  }
}
function _setDomChildOrder(eContainer, orderedChildren) {
  for (let i = 0; i < orderedChildren.length; i++) {
    const correctCellAtIndex = orderedChildren[i];
    const actualCellAtIndex = eContainer.children[i];
    if (actualCellAtIndex !== correctCellAtIndex) {
      eContainer.insertBefore(correctCellAtIndex, actualCellAtIndex);
    }
  }
}
function _camelCaseToHyphenated(camelCase) {
  return camelCase.replace(/[A-Z]/g, (s) => `-${s.toLocaleLowerCase()}`);
}
function _addStylesToElement(eElement, styles) {
  if (!styles) {
    return;
  }
  for (const key of Object.keys(styles)) {
    const value = styles[key];
    if (!key?.length || value == null) {
      continue;
    }
    const parsedKey = _camelCaseToHyphenated(key);
    const valueAsString = value.toString();
    const parsedValue = valueAsString.replace(/(?<!\s)\s*!important/g, "");
    const priority = parsedValue.length != valueAsString.length ? "important" : void 0;
    eElement.style.setProperty(parsedKey, parsedValue, priority);
  }
}
function _isElementOverflowingCallback(getElement) {
  return () => {
    const element = getElement();
    if (!element) {
      return true;
    }
    return _isHorizontalScrollShowing(element) || _isVerticalScrollShowing(element);
  };
}
function _isHorizontalScrollShowing(element) {
  return element.clientWidth < element.scrollWidth;
}
function _isVerticalScrollShowing(element) {
  if (element.clientHeight >= element.scrollHeight) {
    return false;
  }
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  const content = range.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  return content.height === 0 || content.top < box.top || content.bottom > box.bottom;
}
function _setElementWidth(element, width) {
  if (width === "flex") {
    element.style.removeProperty("width");
    element.style.removeProperty("minWidth");
    element.style.removeProperty("maxWidth");
    element.style.flex = "1 1 auto";
  } else {
    _setFixedWidth(element, width);
  }
}
function _setFixedWidth(element, width) {
  width = _formatSize(width);
  element.style.width = width;
  element.style.maxWidth = width;
  element.style.minWidth = width;
}
function _setFixedHeight(element, height) {
  height = _formatSize(height);
  element.style.height = height;
  element.style.maxHeight = height;
  element.style.minHeight = height;
}
function _formatSize(size) {
  return typeof size === "number" ? `${size}px` : size;
}
function _isNodeOrElement(o) {
  return o instanceof Node || o instanceof HTMLElement;
}
function _addOrRemoveAttribute(element, name, value) {
  if (value == null || value === "") {
    element.removeAttribute(name);
  } else {
    element.setAttribute(name, value.toString());
  }
}
function _placeCaretAtEnd(beans, contentElement) {
  if (!contentElement.isContentEditable) {
    return;
  }
  const selection = _getWindow(beans).getSelection();
  if (!selection) {
    return;
  }
  const range = _getDocument(beans).createRange();
  range.selectNodeContents(contentElement);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}
function _observeResize(beans, element, callback) {
  const win = _getWindow(beans);
  const ResizeObserverImpl = win.ResizeObserver;
  const resizeObserver = ResizeObserverImpl ? new ResizeObserverImpl(callback) : null;
  resizeObserver?.observe(element);
  return () => resizeObserver?.disconnect();
}
function _observeIntersection(beans, element, callback, options) {
  const win = _getWindow(beans);
  const IntersectionObserver = win.IntersectionObserver;
  const intersectionObserver = IntersectionObserver ? new IntersectionObserver((entries) => {
    callback(_last(entries));
  }, options) : null;
  intersectionObserver?.observe(element);
  return () => intersectionObserver?.disconnect();
}
function _requestAnimationFrame(beans, callback) {
  const win = _getWindow(beans);
  if (win.requestAnimationFrame) {
    win.requestAnimationFrame(callback);
  } else if (win.webkitRequestAnimationFrame) {
    win.webkitRequestAnimationFrame(callback);
  } else {
    win.setTimeout(callback, 0);
  }
}
function _throttleToFrame(bean, getBeans, callback) {
  let queued = false;
  const run = () => {
    if (bean.isAlive()) {
      queued = false;
      callback();
    }
  };
  return () => {
    if (!queued) {
      queued = true;
      _requestAnimationFrame(getBeans(), run);
    }
  };
}
var DataRefAttribute = "data-ref";
var whitespaceNode;
function getWhitespaceNode() {
  whitespaceNode ?? (whitespaceNode = document.createTextNode(" "));
  return whitespaceNode.cloneNode();
}
function _createAgElement(params) {
  const { attrs, children, cls, ref, role, tag } = params;
  const element = document.createElement(tag);
  if (cls) {
    element.className = cls;
  }
  if (ref) {
    element.setAttribute(DataRefAttribute, ref);
  }
  if (role) {
    element.setAttribute("role", role);
  }
  if (tag === "button") {
    element.setAttribute("type", "button");
  }
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      element.setAttribute(key, attrs[key]);
    }
  }
  if (children) {
    if (typeof children === "string") {
      element.textContent = children;
    } else {
      let addFirstWhitespace = true;
      for (const child of children) {
        if (child) {
          if (typeof child === "string") {
            element.appendChild(document.createTextNode(child));
            addFirstWhitespace = false;
          } else if (typeof child === "function") {
            element.appendChild(child());
          } else {
            if (addFirstWhitespace) {
              element.appendChild(getWhitespaceNode());
              addFirstWhitespace = false;
            }
            element.append(_createAgElement(child));
            element.appendChild(getWhitespaceNode());
          }
        }
      }
    }
  }
  return element;
}

// packages/ag-stack/src/utils/event.ts
var PASSIVE_EVENTS = ["touchstart", "touchend", "touchmove", "touchcancel", "scroll"];
var NON_PASSIVE_EVENTS = ["wheel"];
var PASSIVE_LISTENER = { passive: true };
var ACTIVE_LISTENER = { passive: false };
var supports = {};
var _isEventSupported = /* @__PURE__ */ (() => {
  const tags = {
    select: "input",
    change: "input",
    submit: "form",
    reset: "form",
    error: "img",
    load: "img",
    abort: "img"
  };
  const eventChecker = (eventName) => {
    if (typeof supports[eventName] === "boolean") {
      return supports[eventName];
    }
    const el = document.createElement(tags[eventName] || "div");
    eventName = "on" + eventName;
    return supports[eventName] = eventName in el;
  };
  return eventChecker;
})();
function _isElementInEventPath(element, event) {
  if (!event || !element) {
    return false;
  }
  return _getEventPath(event).indexOf(element) >= 0;
}
function _isElementOnListenerPath(element, event, point) {
  const currentTarget = event.currentTarget;
  const listenerRoot = currentTarget instanceof Node ? currentTarget.getRootNode() : null;
  let seen = element;
  let root = element.getRootNode();
  while (root !== listenerRoot && root instanceof ShadowRoot) {
    seen = root.mode === "closed" ? root.host : seen;
    root = root.host.getRootNode();
  }
  const path = event.composedPath();
  return seen === element ? path.includes(element) : path[0] === seen && (!point || _isPointInside(point, element.getBoundingClientRect()));
}
function _isPointInside({ clientX, clientY }, { left, right, top, bottom }) {
  return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
}
function _createEventPath(event) {
  const res = [];
  let pointer = event.target;
  while (pointer) {
    res.push(pointer);
    pointer = pointer.parentElement;
  }
  return res;
}
function _getEventPath(event) {
  const eventNoType = event;
  if (eventNoType.path) {
    return eventNoType.path;
  }
  if (eventNoType.composedPath) {
    return eventNoType.composedPath();
  }
  return _createEventPath(eventNoType);
}
function _addManagedElementListeners(bean, element, handlers) {
  return bean.addManagedListeners(
    element,
    handlers,
    element instanceof HTMLElement ? getPassiveListenerOptions : void 0
  );
}
function getPassiveListenerOptions(event) {
  if (PASSIVE_EVENTS.includes(event)) {
    return PASSIVE_LISTENER;
  }
  if (NON_PASSIVE_EVENTS.includes(event)) {
    return ACTIVE_LISTENER;
  }
  return void 0;
}
function _areEventsNear(e1, e2, pixelCount) {
  if (pixelCount === 0) {
    return false;
  }
  const diffX = Math.abs(e1.clientX - e2.clientX);
  const diffY = Math.abs(e1.clientY - e2.clientY);
  return Math.max(diffX, diffY) <= pixelCount;
}
var _getFirstActiveTouch = (touch, touchList) => {
  const identifier = touch.identifier;
  for (let i = 0, len = touchList.length; i < len; ++i) {
    const item = touchList[i];
    if (item.identifier === identifier) {
      return item;
    }
  }
  return null;
};
function _isEventFromThisInstance(beans, event) {
  return beans.environment.isElementInThisInstance(event.target);
}
function _anchorElementToMouseMoveEvent(element, mouseMoveEvent, beans) {
  const eRect = element.getBoundingClientRect();
  const height = eRect.height;
  const browserWidth = _getBodyWidth(beans) - 2;
  const browserHeight = _getBodyHeight(beans) - 2;
  const offsetParent = element.offsetParent;
  if (!offsetParent) {
    return;
  }
  const offsetParentSize = _getElementRectWithOffset(element.offsetParent);
  const { clientY, clientX } = mouseMoveEvent;
  let top = clientY - offsetParentSize.top - height / 2;
  let left = clientX - offsetParentSize.left - 10;
  const eDocument = _getDocument(beans);
  const win = eDocument.defaultView || window;
  const windowScrollY = win.pageYOffset || eDocument.documentElement.scrollTop;
  const windowScrollX = win.pageXOffset || eDocument.documentElement.scrollLeft;
  if (browserWidth > 0 && left + element.clientWidth > browserWidth + windowScrollX) {
    left = browserWidth + windowScrollX - element.clientWidth;
  }
  if (left < 0) {
    left = 0;
  }
  if (browserHeight > 0 && top + element.clientHeight > browserHeight + windowScrollY) {
    top = browserHeight + windowScrollY - element.clientHeight;
  }
  if (top < 0) {
    top = 0;
  }
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
}
var addTempEventHandlers = (list, ...handlers) => {
  for (const handler of handlers) {
    const [target, type, eventListener, options] = handler;
    target.addEventListener(type, eventListener, options);
    list.push(handler);
  }
};
var clearTempEventHandlers = (list) => {
  if (list) {
    for (const [target, type, listener, options] of list) {
      target.removeEventListener(type, listener, options);
    }
    list.length = 0;
  }
};
var preventEventDefault = (event) => {
  if (event.cancelable) {
    event.preventDefault();
  }
};

// packages/ag-stack/src/events/localEventService.ts
var LocalEventService = class {
  constructor() {
    this.allSyncListeners = /* @__PURE__ */ new Map();
    // Created on first use: grid code adds async and global listeners only on its own service.
    this.allAsyncListeners = null;
    // Replaced on change, never mutated, so a running dispatch keeps the global listeners it started with.
    this.globalSyncListeners = null;
    this.globalAsyncListeners = null;
    this.asyncQueue = null;
    this.scheduled = false;
  }
  setFrameworkOverrides(frameworkOverrides) {
    this.frameworkOverrides = frameworkOverrides;
  }
  noRegisteredListenersExist() {
    return this.allSyncListeners.size === 0 && !this.allAsyncListeners?.size && this.globalSyncListeners === null && this.globalAsyncListeners === null;
  }
  /** Whether dispatching `eventType` would reach a listener, so a caller can skip building the event. Any global
   *  listener counts, even one limited to other types: on the grid's service (it always has one) this is `true`. */
  hasListeners(eventType) {
    return this.allSyncListeners.has(eventType) || !!this.allAsyncListeners?.has(eventType) || this.globalSyncListeners !== null || this.globalAsyncListeners !== null;
  }
  addEventListener(eventType, listener, async = false) {
    let listenerMap = async ? this.allAsyncListeners : this.allSyncListeners;
    if (listenerMap === null) {
      listenerMap = /* @__PURE__ */ new Map();
      this.allAsyncListeners = listenerMap;
    }
    const listeners = listenerMap.get(eventType);
    if (listeners === void 0) {
      listenerMap.set(eventType, listener);
    } else if (typeof listeners !== "function") {
      listeners.add(listener);
    } else if (listeners !== listener) {
      const created = /* @__PURE__ */ new Set();
      created.add(listeners);
      created.add(listener);
      listenerMap.set(eventType, created);
    }
  }
  removeEventListener(eventType, listener, async = false) {
    const listenerMap = async ? this.allAsyncListeners : this.allSyncListeners;
    if (listenerMap === null) {
      return;
    }
    const listeners = listenerMap.get(eventType);
    if (listeners === listener || typeof listeners === "object" && listeners.delete(listener) && listeners.size === 0) {
      listenerMap.delete(eventType);
    }
  }
  /** Receives only `eventTypes` (every type when absent) but `exceptEventTypes`; each add registers it again. */
  addGlobalListener(listener, async = false, eventTypes, exceptEventTypes) {
    const entry = {
      listener,
      eventTypes: eventTypes ?? null,
      exceptEventTypes: exceptEventTypes ?? null
    };
    if (async) {
      this.globalAsyncListeners = withGlobalListener(this.globalAsyncListeners, entry);
    } else {
      this.globalSyncListeners = withGlobalListener(this.globalSyncListeners, entry);
    }
  }
  removeGlobalListener(listener, async = false) {
    if (async) {
      this.globalAsyncListeners = withoutGlobalListener(this.globalAsyncListeners, listener);
    } else {
      this.globalSyncListeners = withoutGlobalListener(this.globalSyncListeners, listener);
    }
  }
  dispatchEvent(event) {
    this.dispatch(event);
  }
  /** Like `dispatchEvent`, but a sync listener that throws does not stop later ones; returns the errors thrown, in order. */
  dispatchEventCollectingErrors(event) {
    const errors = [];
    this.dispatch(event, errors);
    return errors;
  }
  dispatch(event, errors) {
    const eventType = event.type;
    if ("event" in event) {
      const browserEvent = event.event;
      if (typeof Event !== "undefined" && browserEvent instanceof Event) {
        event.eventPath = browserEvent.composedPath();
      }
    }
    const asyncListeners = this.allAsyncListeners?.get(eventType);
    if (typeof asyncListeners === "function") {
      this.queueListener(asyncListeners, event);
    } else if (asyncListeners !== void 0) {
      for (const listener of asyncListeners) {
        this.queueListener(listener, event);
      }
    }
    const globalAsyncListeners = this.globalAsyncListeners;
    if (globalAsyncListeners !== null) {
      for (let i = 0, len = globalAsyncListeners.length; i < len; ++i) {
        const entry = globalAsyncListeners[i];
        if (receivesEventType(entry, eventType)) {
          this.queueListener(entry, event);
        } else {
          this.scheduleFlush();
        }
      }
    }
    const listeners = this.allSyncListeners.get(eventType);
    if (listeners === void 0 && this.globalSyncListeners === null) {
      return;
    }
    const frameworkOverrides = this.frameworkOverrides;
    if (frameworkOverrides) {
      frameworkOverrides.wrapIncoming(() => this.callListeners(event, listeners, errors));
    } else {
      this.callListeners(event, listeners, errors);
    }
  }
  callListeners(event, listeners, errors) {
    if (typeof listeners === "function") {
      callListener(listeners, event, void 0, errors);
    } else if (listeners !== void 0) {
      const snapshot = Array.from(listeners);
      for (let i = 0, len = snapshot.length; i < len; ++i) {
        const listener = snapshot[i];
        if (listeners.has(listener)) {
          callListener(listener, event, void 0, errors);
        }
      }
    }
    const globalListeners = this.globalSyncListeners;
    if (globalListeners !== null) {
      const eventType = event.type;
      for (let i = 0, len = globalListeners.length; i < len; ++i) {
        const entry = globalListeners[i];
        if (receivesEventType(entry, eventType)) {
          callListener(entry.listener, eventType, event, errors);
        }
      }
    }
  }
  // batched into one setTimeout per VM turn, as setTimeout is expensive
  queueListener(listener, event) {
    const queue = this.asyncQueue;
    if (queue === null) {
      this.asyncQueue = [listener, event];
    } else {
      queue.push(listener, event);
    }
    this.scheduleFlush();
  }
  // the first call within a VM turn schedules the 'flush queue' method, later ones find it already scheduled
  scheduleFlush() {
    if (this.scheduled) {
      return;
    }
    const flush = this.flushAsyncQueue.bind(this);
    const frameworkOverrides = this.frameworkOverrides;
    if (frameworkOverrides) {
      frameworkOverrides.wrapIncoming(() => setTimeout(flush, 0));
    } else {
      setTimeout(flush, 0);
    }
    this.scheduled = true;
  }
  // this happens in the next VM turn only, and empties the queue of events
  flushAsyncQueue() {
    this.scheduled = false;
    const queue = this.asyncQueue;
    this.asyncQueue = null;
    if (queue === null) {
      return;
    }
    const frameworkOverrides = this.frameworkOverrides;
    if (frameworkOverrides) {
      frameworkOverrides.wrapIncoming(() => callQueuedListeners(queue));
    } else {
      callQueuedListeners(queue);
    }
  }
};
function callQueuedListeners(queue) {
  for (let i = 0, len = queue.length; i < len; i += 2) {
    const listener = queue[i];
    const event = queue[i + 1];
    if (typeof listener === "function") {
      listener(event);
    } else {
      listener.listener(event.type, event);
    }
  }
}
function callListener(listener, a, b, errors) {
  if (!errors) {
    listener(a, b);
  } else {
    try {
      listener(a, b);
    } catch (error) {
      errors.push(error);
    }
  }
}
function receivesEventType(entry, eventType) {
  return (entry.eventTypes?.has(eventType) ?? true) && !entry.exceptEventTypes?.has(eventType);
}
function withGlobalListener(globalListeners, entry) {
  return globalListeners === null ? [entry] : [...globalListeners, entry];
}
function withoutGlobalListener(globalListeners, listener) {
  if (globalListeners === null) {
    return null;
  }
  const index = findGlobalListener(globalListeners, listener);
  if (index === -1) {
    return globalListeners;
  }
  if (globalListeners.length === 1) {
    return null;
  }
  const updated = globalListeners.slice();
  updated.splice(index, 1);
  return updated;
}
function findGlobalListener(globalListeners, listener) {
  const len = globalListeners.length;
  let index = 0;
  while (index < len && globalListeners[index].listener !== listener) {
    ++index;
  }
  return index === len ? -1 : index;
}

// packages/ag-stack/src/events/touchListener.ts
var DOUBLE_TAP_MILLISECONDS = 500;
var LONG_PRESS_MILLISECONDS = FAST_TEST_TIMINGS ? 0 : 550;
var AG_GRID_TOUCH_LISTENER_STATE = "__ag_Grid_Touch_Listener_State";
var getTouchListenerState = (event) => {
  const trackedEvent = event;
  return trackedEvent[AG_GRID_TOUCH_LISTENER_STATE] ?? (trackedEvent[AG_GRID_TOUCH_LISTENER_STATE] = {});
};
var claimTouchStart = (event) => {
  const state = getTouchListenerState(event);
  if (state.touchStartClaimed) {
    return false;
  }
  state.touchStartClaimed = true;
  return true;
};
var addHandledTouchEvent = (event, eventType) => {
  const state = getTouchListenerState(event);
  let eventTypes = state.handledEvents;
  if (!eventTypes) {
    eventTypes = /* @__PURE__ */ new Set();
    state.handledEvents = eventTypes;
  } else if (eventTypes.has(eventType)) {
    return false;
  }
  eventTypes.add(eventType);
  return true;
};
var TouchListener = class {
  constructor(eElement, options) {
    this.eElement = eElement;
    this.startListener = null;
    this.handlers = [];
    this.eventSvc = void 0;
    this.touchStart = null;
    this.lastTapTime = null;
    this.longPressTimer = 0;
    this.moved = false;
    this.longTapFired = false;
    this.longTapTargetResolved = false;
    this.touchStartEvent = null;
    this.listenerCounts = { tap: 0, doubleTap: 0, longTap: 0 };
    const resolvedOptions = typeof options === "boolean" ? { preventClick: options } : options;
    this.preventClick = resolvedOptions?.preventClick ?? false;
    this.capture = resolvedOptions?.capture ?? false;
    this.yieldsLongTap = resolvedOptions?.yieldsLongTap ?? false;
    this.shouldHandleLongTap = resolvedOptions?.shouldHandleLongTap;
    this.onLongTapDetected = resolvedOptions?.onLongTapDetected;
    this.shouldTrackTouch = resolvedOptions?.shouldTrackTouch;
    this.getLongTapTarget = resolvedOptions?.getLongTapTarget;
  }
  addEventListener(eventType, listener) {
    let eventSvc = this.eventSvc;
    if (!eventSvc) {
      if (eventSvc === null) {
        return;
      }
      this.eventSvc = eventSvc = new LocalEventService();
      const startListener = this.onTouchStart.bind(this);
      this.startListener = startListener;
      this.eElement.addEventListener("touchstart", startListener, { passive: true, capture: this.capture });
    }
    eventSvc.addEventListener(eventType, listener);
    this.listenerCounts[eventType]++;
  }
  removeEventListener(eventType, listener) {
    this.eventSvc?.removeEventListener(eventType, listener);
    this.listenerCounts[eventType]--;
  }
  onTouchStart(touchEvent) {
    if (this.touchStart || this.shouldTrackTouch?.(touchEvent) === false || !this.capture && !claimTouchStart(touchEvent)) {
      return;
    }
    const touchStart = touchEvent.touches[0];
    this.touchStart = touchStart;
    this.touchStartEvent = touchEvent;
    this.registerLongTapCandidate(touchEvent);
    const handlers = this.handlers;
    if (!handlers.length) {
      const eElement = this.eElement;
      const doc = eElement.ownerDocument ?? eElement;
      const touchMove = this.onTouchMove.bind(this);
      const touchEnd = this.onTouchEnd.bind(this);
      const touchCancel = this.onTouchCancel.bind(this);
      const suppressLateNativeMenu = this.suppressLateNativeMenu.bind(this);
      const contextMenu = this.onContextMenu.bind(this);
      const passiveTrue = { passive: true };
      const passiveFalse = { passive: false };
      addTempEventHandlers(
        handlers,
        [eElement, "touchmove", touchMove, passiveTrue],
        [doc, "touchcancel", touchCancel, passiveTrue],
        // we set passive=false, as we want to prevent default on this event
        [doc, "touchend", touchEnd, passiveFalse],
        [doc, "contextmenu", suppressLateNativeMenu, { passive: false, capture: true }],
        [doc, "contextmenu", contextMenu, passiveFalse]
      );
    }
    this.clearLongPress();
    this.longPressTimer = window.setTimeout(() => {
      this.longPressTimer = 0;
      if (this.touchStart === touchStart && !this.moved) {
        const ownsLongTap = this.isLongTapOwner(touchEvent, touchStart) && addHandledTouchEvent(touchEvent, "longTap");
        this.moved = true;
        this.longTapFired = ownsLongTap || !!this.onLongTapDetected;
        const event = { type: "longTap", touchStart, touchEvent };
        this.onLongTapDetected?.(event);
        if (ownsLongTap) {
          this.eventSvc?.dispatchEvent(event);
        }
      }
    }, LONG_PRESS_MILLISECONDS);
  }
  onTouchMove(touchEvent) {
    const { moved, touchStart } = this;
    if (!moved && touchStart) {
      const touch = _getFirstActiveTouch(touchStart, touchEvent.touches);
      const eventIsFarAway = touch && !_areEventsNear(touch, touchStart, 4);
      if (eventIsFarAway) {
        this.clearLongPress();
        this.moved = true;
      }
    }
  }
  onTouchEnd(touchEvent) {
    const touchStart = this.touchStart;
    if (!touchStart || !_getFirstActiveTouch(touchStart, touchEvent.changedTouches)) {
      return;
    }
    const longTapHandled = !!this.touchStartEvent && getTouchListenerState(this.touchStartEvent).handledEvents?.has("longTap");
    if (!this.moved && !longTapHandled) {
      if (this.listenerCounts.tap > 0 && addHandledTouchEvent(touchEvent, "tap")) {
        this.eventSvc?.dispatchEvent({ type: "tap", touchStart });
      }
      this.checkDoubleTap(touchStart, touchEvent);
    }
    if (this.preventClick || this.longTapFired) {
      preventEventDefault(touchEvent);
    }
    this.cancel();
  }
  onTouchCancel(touchEvent) {
    const touchStart = this.touchStart;
    if (!touchStart || !_getFirstActiveTouch(touchStart, touchEvent.changedTouches)) {
      return;
    }
    this.lastTapTime = null;
    this.cancel();
  }
  suppressLateNativeMenu(event) {
    if (!this.longTapFired || !this.isOnTouchedElement(event)) {
      return;
    }
    preventEventDefault(event);
    event.stopImmediatePropagation();
  }
  onContextMenu(event) {
    if (!this.isOnTouchedElement(event)) {
      return;
    }
    const state = getTouchListenerState(event);
    if (event.defaultPrevented && !state.contextMenuSuppressed) {
      this.consumeGesture();
      return;
    }
    if (this.resolveLongTapTarget() && this.canHandleLongTap()) {
      state.contextMenuSuppressed = true;
      preventEventDefault(event);
    }
  }
  /** Whether a document listener sees `event`, a context menu, raised at the element the held touch started on. */
  isOnTouchedElement(event) {
    const touchStart = this.touchStart;
    return !!touchStart && _isElementOnListenerPath(touchStart.target, event, event);
  }
  canHandleLongTap() {
    return this.longTapEligible ?? (this.longTapEligible = this.shouldHandleLongTap?.() ?? true);
  }
  registerLongTapCandidate(touchEvent) {
    if (this.listenerCounts.longTap === 0) {
      return;
    }
    const state = getTouchListenerState(touchEvent);
    const candidates = state.longTapCandidates;
    if (candidates) {
      candidates.push(this);
    } else {
      state.longTapCandidates = [this];
    }
  }
  isLongTapOwner(touchEvent, touchStart) {
    const candidates = getTouchListenerState(touchEvent).longTapCandidates;
    let owner;
    for (const candidate of candidates ?? []) {
      if (!candidate.canOwnLongTap(touchStart)) {
        continue;
      }
      if (!owner) {
        owner = candidate;
      } else if (owner.yieldsLongTap !== candidate.yieldsLongTap) {
        if (owner.yieldsLongTap) {
          owner = candidate;
        }
      } else {
        const ownerTarget = owner.resolveLongTapTarget();
        const candidateTarget = candidate.resolveLongTapTarget();
        if (ownerTarget !== candidateTarget && ownerTarget.contains(candidateTarget)) {
          owner = candidate;
        }
      }
    }
    return owner === this;
  }
  canOwnLongTap(touchStart) {
    return this.touchStart?.identifier === touchStart.identifier && !this.moved && this.listenerCounts.longTap > 0 && !!this.resolveLongTapTarget() && this.canHandleLongTap();
  }
  resolveLongTapTarget() {
    if (!this.longTapTargetResolved) {
      this.longTapTargetResolved = true;
      const touchStart = this.touchStart;
      const touchStartEvent = this.touchStartEvent;
      this.longTapTarget = touchStart && touchStartEvent && this.getLongTapTarget ? this.getLongTapTarget(touchStartEvent, touchStart) : this.eElement instanceof Element ? this.eElement : void 0;
    }
    return this.longTapTarget;
  }
  checkDoubleTap(touchStart, touchEvent) {
    let now = Date.now();
    const lastTapTime = this.lastTapTime;
    if (lastTapTime) {
      const interval = now - lastTapTime;
      if (interval <= DOUBLE_TAP_MILLISECONDS && this.listenerCounts.doubleTap > 0 && addHandledTouchEvent(touchEvent, "doubleTap")) {
        this.eventSvc?.dispatchEvent({ type: "doubleTap", touchStart });
        now = null;
      }
    }
    this.lastTapTime = now;
  }
  consumeGesture() {
    this.clearLongPress();
    this.moved = true;
    this.longTapFired = true;
  }
  cancel() {
    this.clearLongPress();
    clearTempEventHandlers(this.handlers);
    this.touchStart = null;
    this.touchStartEvent = null;
  }
  clearLongPress() {
    if (this.longPressTimer !== 0) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = 0;
    }
    this.moved = false;
    this.longTapFired = false;
    this.longTapEligible = void 0;
    this.longTapTarget = void 0;
    this.longTapTargetResolved = false;
  }
  destroy() {
    const startListener = this.startListener;
    if (startListener) {
      this.startListener = null;
      this.eElement.removeEventListener("touchstart", startListener, this.capture);
    }
    this.cancel();
    this.eElement = null;
    this.eventSvc = null;
  }
};

// packages/ag-stack/src/theming/staticCssThemeTypes.ts
var staticCssThemeBrand = /* @__PURE__ */ Symbol();
var _isStaticCssTheme = (theme) => typeof theme === "object" && theme !== null && staticCssThemeBrand in theme;

// packages/ag-stack/src/theming/themeUtils.ts
var kebabCase = (str) => str.replace(/[A-Z]|\d+/g, (m) => `-${m}`).toLowerCase();
var paramToVariableName = (paramName) => `--ag-${kebabCase(paramName)}`;
var paramToVariableExpression = (paramName) => `var(${paramToVariableName(paramName)})`;
var clamp = (value, min, max) => Math.max(min, Math.min(max, value));
var memoize = (fn) => {
  const values = /* @__PURE__ */ new Map();
  return (a) => {
    const key = a;
    if (!values.has(key)) {
      values.set(key, fn(a));
    }
    return values.get(key);
  };
};
var accentMix = (mix) => ({ ref: "accentColor", mix });
var foregroundMix = (mix) => ({ ref: "foregroundColor", mix });
var foregroundBackgroundMix = (mix) => ({
  ref: "foregroundColor",
  mix,
  onto: "backgroundColor"
});
var foregroundHeaderBackgroundMix = (mix) => ({
  ref: "foregroundColor",
  mix,
  onto: "headerBackgroundColor"
});
var backgroundColor = { ref: "backgroundColor" };
var foregroundColor = { ref: "foregroundColor" };
var accentColor = { ref: "accentColor" };

// packages/ag-stack/src/theming/staticCssTheme.ts
var _STATIC_CSS_THEME_CLASS = "ag-static-css-theme";
var _STATIC_CSS_INHERIT_CLASS = "ag-static-css-inherit";
var _themePartClass = (partOrFeatureName) => `ag-theme-part-${kebabCase(partOrFeatureName)}`;
var _themePartOverrideClass = (partName) => `ag-theme-override-${kebabCase(partName)}`;
var _staticCssPartName = (feature, value) => kebabCase(`${feature}-${value}`);
var _staticCssGridFile = (linked) => linked ? "ag-grid-linked" : "ag-grid";
var _staticCssIconSetFile = (iconSet, linked) => `${_staticCssPartName("iconSet", iconSet)}${linked ? "-linked" : ""}`;
var _STATIC_CSS_THEME_DEFAULT_PARTS = {
  quartz: {
    buttonStyle: "quartz",
    checkboxStyle: "default",
    colorScheme: "variable",
    iconSet: "quartzRegular",
    tabStyle: "quartz",
    inputStyle: "bordered",
    columnDropStyle: "bordered"
  },
  alpine: {
    buttonStyle: "alpine",
    checkboxStyle: "default",
    colorScheme: "variable",
    iconSet: "alpine",
    tabStyle: "alpine",
    inputStyle: "bordered",
    columnDropStyle: "bordered"
  },
  balham: {
    buttonStyle: "balham",
    checkboxStyle: "default",
    colorScheme: "variable",
    iconSet: "balham",
    tabStyle: "rolodex",
    inputStyle: "bordered",
    columnDropStyle: "plain"
  },
  material: {
    buttonStyle: "base",
    checkboxStyle: "default",
    colorScheme: "variable",
    iconSet: "material",
    tabStyle: "material",
    inputStyle: "underlined",
    columnDropStyle: "plain"
  },
  opal: {
    buttonStyle: "opal",
    checkboxStyle: "default",
    colorScheme: "opalVariable",
    iconSet: "opal",
    tabStyle: "opal",
    inputStyle: "bordered",
    columnDropStyle: "bordered"
  }
};
var _a;
_a = staticCssThemeBrand;
var StaticCssThemeImpl = class {
  constructor(options) {
    this.options = options;
    this[_a] = true;
    this._type = "static";
  }
  _getCssClasses() {
    if (!this.cssClasses) {
      const { options } = this;
      const theme = options.theme ?? "quartz";
      const defaultParts = _STATIC_CSS_THEME_DEFAULT_PARTS[theme] ?? _STATIC_CSS_THEME_DEFAULT_PARTS.quartz;
      let applyClass = `${_STATIC_CSS_THEME_CLASS} ag-theme-${theme}`;
      const features = Object.keys(defaultParts);
      for (let i = 0, len = features.length; i < len; ++i) {
        const feature = features[i];
        const chosen = options[feature];
        const partName = `${feature}-${chosen ?? defaultParts[feature]}`;
        const partClass = _themePartClass(partName);
        const linked = feature === "iconSet" && options.useLinkedImages;
        applyClass += " " + (linked ? partClass + "-linked" : partClass);
        if (chosen != null && chosen !== defaultParts[feature]) {
          applyClass += " " + _themePartOverrideClass(partName);
        }
      }
      const { rootClass } = options;
      if (rootClass) {
        applyClass += " " + rootClass;
      }
      this.cssClasses = [_STATIC_CSS_INHERIT_CLASS, applyClass];
    }
    return this.cssClasses;
  }
};
var staticCssTheme = (options = {}) => new StaticCssThemeImpl({ ...options });

// packages/ag-stack/src/utils/browser.ts
var isSafari;
var isFirefox;
var isMacOs;
var isIOS;
var realCssEngine;
var maxDivHeight;
function _isBrowserSafari() {
  if (isSafari === void 0) {
    isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  }
  return isSafari;
}
function _isBrowserFirefox() {
  if (isFirefox === void 0) {
    isFirefox = /(firefox)/i.test(navigator.userAgent);
  }
  return isFirefox;
}
function _isMacOsUserAgent() {
  if (isMacOs === void 0) {
    isMacOs = /(Mac|iPhone|iPod|iPad)/i.test(navigator.platform);
  }
  return isMacOs;
}
function _isIOSUserAgent() {
  if (isIOS === void 0) {
    isIOS = /iPad|iPhone|iPod/.test(navigator.platform) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  }
  return isIOS;
}
function _getTabIndex(el) {
  if (!el) {
    return null;
  }
  const numberTabIndex = el.tabIndex;
  const tabIndex = el.getAttribute("tabIndex");
  if (numberTabIndex === -1 && (tabIndex === null || tabIndex === "" && !_isBrowserFirefox())) {
    return null;
  }
  return numberTabIndex.toString();
}
var CSS_ENGINE_PROBE_PROPERTY = "--ag-css-engine-probe";
var CSS_ENGINE_PROBE_VALUE = "137px";
function _isRealCssEngine() {
  if (realCssEngine !== void 0) {
    return realCssEngine;
  }
  const body = typeof document === "undefined" ? null : document.body;
  if (!body) {
    return null;
  }
  const parent = document.createElement("div");
  parent.style.setProperty(CSS_ENGINE_PROBE_PROPERTY, CSS_ENGINE_PROBE_VALUE);
  const child = document.createElement("div");
  parent.appendChild(child);
  body.appendChild(parent);
  realCssEngine = getComputedStyle(child).getPropertyValue(CSS_ENGINE_PROBE_PROPERTY).trim() === CSS_ENGINE_PROBE_VALUE;
  parent.remove();
  return realCssEngine;
}
function _getMaxDivHeight() {
  if (maxDivHeight !== void 0) {
    return maxDivHeight;
  }
  if (!document.body) {
    return -1;
  }
  let res = 1e6;
  const testUpTo = _isBrowserFirefox() ? 6e6 : 1e9;
  const div = document.createElement("div");
  document.body.appendChild(div);
  while (true) {
    const test = res * 2;
    div.style.height = test + "px";
    if (test > testUpTo || div.clientHeight !== test) {
      break;
    } else {
      res = test;
    }
  }
  div.remove();
  maxDivHeight = res;
  return res;
}

// packages/ag-stack/src/version.ts
var VERSION = "37.0.0-beta.20261227.2027";

// packages/ag-stack/src/theming/shared/shared.css
var shared_default = ':where([class^=ag-]),:where([class^=ag-]):after,:where([class^=ag-]):before{box-sizing:border-box;scrollbar-width:var(--ag-scrollbar-width)}:where([class^=ag-]):where(button){color:inherit}:where([class^=ag-]):where(input:not([type]),input[type=text],input[type=number],input[type=tel],input[type=date],input[type=datetime-local],textarea){font-family:inherit;font-size:inherit;line-height:inherit;padding:0;&:where(:focus){outline:var(--ag-internal-accessible-no-outline,revert)}}:where([class^=ag-]):where(div,span,label):focus-visible{box-shadow:inset var(--ag-focus-shadow);outline:var(--ag-internal-accessible-no-outline,revert);&:where(.invalid){box-shadow:inset var(--ag-focus-error-shadow)}}:where([class^=ag-]) ::-ms-clear{display:none}.ag-hidden{display:none!important}.ag-invisible{visibility:hidden!important}.ag-tab-guard{display:block;height:0;pointer-events:none;position:absolute;width:0}.ag-tab-guard-top{top:1px}.ag-tab-guard-bottom{bottom:1px}.ag-measurement-container{height:0;overflow:hidden;visibility:hidden;width:0}.ag-measurement-element-border{display:inline-block}.ag-measurement-element-border:before{border-left:var(--ag-internal-measurement-border);content:"";display:block}.ag-aria-description-container{border:0;clip-path:inset(50%);height:1px;overflow:hidden;padding:0;position:absolute;white-space:nowrap;width:1px;z-index:9999}.ag-popup{display:contents}.ag-popup-child{max-width:min(100%,calc(100vw - 30px));top:0;z-index:5}.ag-popup-child:where(:not(.ag-tooltip-custom)){box-shadow:var(--ag-popup-shadow)}.ag-input-wrapper,.ag-picker-field-wrapper{align-items:center;display:flex;flex:1 1 auto;line-height:normal;position:relative}.ag-input-field{align-items:center;display:flex;flex-direction:row}.ag-input-field-input:where(:not([type=checkbox],[type=radio])){flex:1 1 auto;min-width:0;width:100%}.ag-styled-root{cursor:default;display:contents;line-height:normal;white-space:normal;-webkit-font-smoothing:antialiased;color:var(--ag-text-color);color-scheme:var(--ag-browser-color-scheme);font-family:var(--ag-font-family);font-size:var(--ag-font-size);font-weight:var(--ag-font-weight);scrollbar-color:var(--ag-scrollbar-thumb-color) var(--ag-scrollbar-track-color);--ag-indentation-level:0;--ag-internal-accessible-color-transition-mode:none;@media not (forced-colors:active){--ag-internal-accessible-no-outline:none;--ag-internal-accessible-color-transition-mode:ease}}:where(.ag-toolbar) .ag-react-container:where(:not(.ag-react-wrapper-block)){display:contents}:where(.ag-icon):before{background-color:currentcolor;content:"";@media (forced-colors:active){background-color:CanvasText}align-items:center;color:inherit;display:flex;font-family:inherit;font-size:var(--ag-icon-size);font-style:normal;font-variant:normal;height:var(--ag-icon-size);justify-content:center;line-height:var(--ag-icon-size);-webkit-mask-size:contain;mask-size:contain;text-transform:none;width:var(--ag-icon-size)}.ag-icon{background-position:50%;background-repeat:no-repeat;background-size:contain;color:var(--ag-icon-color);display:block;height:var(--ag-icon-size);position:relative;-webkit-print-color-adjust:exact;print-color-adjust:exact;-webkit-user-select:none;-moz-user-select:none;user-select:none;width:var(--ag-icon-size);@media (forced-colors:active){background-color:Canvas}}.ag-disabled .ag-icon,[disabled] .ag-icon{opacity:.5}.ag-icon-grip.ag-disabled,.ag-icon-grip[disabled]{opacity:.35}.ag-icon-loading{animation-duration:1s;animation-iteration-count:infinite;animation-name:spin;animation-timing-function:linear}@keyframes spin{0%{transform:rotate(0deg)}to{transform:rotate(1turn)}}.ag-resizer{pointer-events:none;position:absolute;-webkit-user-select:none;-moz-user-select:none;user-select:none;z-index:1}:where(.ag-resizer){&.ag-resizer-topLeft{cursor:nwse-resize;height:5px;left:0;top:0;width:5px}&.ag-resizer-top{cursor:ns-resize;height:5px;left:5px;right:5px;top:0}&.ag-resizer-topRight{cursor:nesw-resize;height:5px;right:0;top:0;width:5px}&.ag-resizer-right{bottom:5px;cursor:ew-resize;right:0;top:5px;width:5px}&.ag-resizer-bottomRight{bottom:0;cursor:nwse-resize;height:5px;right:0;width:5px}&.ag-resizer-bottom{bottom:0;cursor:ns-resize;height:5px;left:5px;right:5px}&.ag-resizer-bottomLeft{bottom:0;cursor:nesw-resize;height:5px;left:0;width:5px}&.ag-resizer-left{bottom:5px;cursor:ew-resize;left:0;top:5px;width:5px}}.ag-menu{background-color:var(--ag-menu-background-color);border:var(--ag-menu-border);border-radius:var(--ag-border-radius);box-shadow:var(--ag-menu-shadow);color:var(--ag-menu-text-color);max-height:100%;overflow-y:auto;position:absolute;-webkit-user-select:none;-moz-user-select:none;user-select:none}';

// packages/ag-stack/src/theming/inject.ts
var IS_SSR = typeof window !== "object" || !window?.document?.fonts?.forEach;
var FORCE_LEGACY_THEMES = false;
var styleInjectionForcedForTesting = false;
var _setStyleInjectionEnabledForTesting = (enabled) => {
  styleInjectionForcedForTesting = enabled;
};
var _isStyleInjectionDisabled = () => IS_SSR && !styleInjectionForcedForTesting || FORCE_LEGACY_THEMES;
var _injectGlobalCSS = (rawCss, styleContainer, debugId, layer, priority, nonce, isParams = false) => {
  if (_isStyleInjectionDisabled()) {
    return;
  }
  let injectedCss = rawCss;
  if (layer) {
    const layerName = CSS.escape(layer).replaceAll(String.raw`\.`, ".");
    injectedCss = `@layer ${layerName} { ${rawCss} }`;
  }
  let injections = injectionState.map.get(styleContainer);
  if (!injections) {
    injections = [];
    injectionState.map.set(styleContainer, injections);
  }
  if (injections.some((i) => i.injectedCss === injectedCss)) {
    return;
  }
  const el = document.createElement("style");
  if (nonce) {
    el.setAttribute("nonce", nonce);
  }
  el.dataset.agCss = debugId;
  el.dataset.agCssVersion = VERSION;
  el.textContent = injectedCss;
  const newInjection = { rawCss, injectedCss, el, priority, isParams };
  let insertAfter;
  for (const injection of injections) {
    if (injection.priority > priority) {
      break;
    }
    insertAfter = injection;
  }
  if (insertAfter) {
    insertAfter.el.after(el);
    const index = injections.indexOf(insertAfter);
    injections.splice(index + 1, 0, newInjection);
  } else {
    if (styleContainer.nodeName === "STYLE") {
      styleContainer.after(el);
    } else {
      styleContainer.insertBefore(el, styleContainer.querySelector(":not(title, meta)"));
    }
    injections.push(newInjection);
  }
  const sheet = el.sheet;
  if (sheet && _isBrowserSafari()) {
    const index = sheet.cssRules.length;
    sheet.insertRule(":root{}", index);
    sheet.deleteRule(index);
  }
};
var _injectCoreAndModuleCSS = (styleContainer, layer, nonce, moduleCss) => {
  _injectGlobalCSS(shared_default, styleContainer, "shared", layer, 0, nonce);
  moduleCss?.forEach(
    (css, debugId) => css.forEach((singleCss) => _injectGlobalCSS(singleCss, styleContainer, debugId, layer, 0, nonce))
  );
};
var _useParamsCss = (environment, paramsCss, paramsDebugId, styleContainer, layer, nonce) => {
  if (_isStyleInjectionDisabled()) {
    return;
  }
  const gridState = injectionState.grids.get(environment);
  if (!gridState) {
    injectionState.grids.set(environment, { styleContainer, paramsCss });
  } else {
    gridState.paramsCss = paramsCss;
  }
  removeStaleParamsCss(styleContainer);
  if (paramsCss && paramsDebugId) {
    _injectGlobalCSS(paramsCss, styleContainer, paramsDebugId, layer, 2, nonce, true);
  }
};
var _unregisterInstanceUsingThemingAPI = (environment) => {
  const styleContainer = injectionState.grids.get(environment)?.styleContainer;
  if (!styleContainer) {
    return;
  }
  injectionState.grids.delete(environment);
  const containerStillInUse = Array.from(injectionState.grids.values()).some(
    (gs) => gs.styleContainer === styleContainer
  );
  if (containerStillInUse) {
    removeStaleParamsCss(styleContainer);
  } else {
    removeStaleParamsCss(styleContainer, true);
    injectionState.map.delete(styleContainer);
  }
};
var removeStaleParamsCss = (styleContainer, deleteAll = false) => {
  const neededCss = /* @__PURE__ */ new Set();
  for (const gs of injectionState.grids.values()) {
    if (gs.styleContainer === styleContainer) {
      neededCss.add(gs.paramsCss);
    }
  }
  const injections = injectionState.map.get(styleContainer) ?? [];
  for (let i = injections.length - 1; i >= 0; i--) {
    if (deleteAll || injections[i].isParams && !neededCss.has(injections[i].rawCss)) {
      injections[i].el.remove();
      injections.splice(i, 1);
    }
  }
};
var getInjectionState = () => {
  const versionMap = globalThis.agStyleInjectionVersions ?? (globalThis.agStyleInjectionVersions = /* @__PURE__ */ new Map());
  let state = versionMap.get(VERSION);
  if (!state) {
    state = {
      map: /* @__PURE__ */ new WeakMap(),
      grids: /* @__PURE__ */ new Map(),
      paramsId: 0
    };
    versionMap.set(VERSION, state);
  }
  return state;
};
var injectionState = getInjectionState();

// packages/ag-stack/src/theming/partImpl.ts
var createPart = (args) => {
  return /* @__PURE__ */ new PartImpl(args);
};
var defaultModeName = "$default";
var partCounter = 0;
var PartImpl = class {
  constructor({ feature, params, modeParams = {}, css, cssImports }) {
    this.feature = feature;
    this.css = css;
    this.cssImports = cssImports;
    this.modeParams = {
      // NOTE: it's important that default is defined first, putting it
      // first in iteration order, because when merging params the default
      // params override any prior modal params, so modal params in this
      // part need to come after default params to prevent them from being
      // immediately overridden.
      [defaultModeName]: {
        ...modeParams[defaultModeName],
        ...params
      },
      ...modeParams
    };
  }
  use(styleContainer, layer, nonce) {
    let inject = this._inject;
    if (inject == null) {
      let { css } = this;
      if (css) {
        const className = `ag-theme-${this.feature ?? "part"}-${++partCounter}`;
        if (typeof css === "function") {
          css = css();
        }
        css = `:where(.${className}) {
${css}
}
`;
        for (const cssImport of this.cssImports ?? []) {
          css = `@import url(${JSON.stringify(cssImport)});
${css}`;
        }
        inject = { css, class: className };
      } else {
        inject = false;
      }
      this._inject = inject;
    }
    if (inject && styleContainer) {
      _injectGlobalCSS(inject.css, styleContainer, inject.class, layer, 1, nonce);
    }
    return inject ? inject.class : false;
  }
};

// packages/ag-stack/src/utils/promise.ts
function _isPromise(fn) {
  return typeof fn.then === "function";
}
function _wrapInterval(action, timeout) {
  return new AgPromise((resolve) => {
    resolve(window.setInterval(action, timeout));
  });
}
var AgPromise = class _AgPromise {
  constructor(callback) {
    this.status = 0 /* IN_PROGRESS */;
    this.resolution = null;
    this.waiters = [];
    callback(
      (value) => this.onDone(value),
      (params) => this.onReject(params)
    );
  }
  static all(promises) {
    return promises.length ? new _AgPromise((resolve) => {
      let remainingToResolve = promises.length;
      const combinedValues = new Array(remainingToResolve);
      promises.forEach((promise, index) => {
        promise.then((value) => {
          combinedValues[index] = value;
          remainingToResolve--;
          if (remainingToResolve === 0) {
            resolve(combinedValues);
          }
        });
      });
    }) : _AgPromise.resolve();
  }
  static resolve(value = null) {
    return new _AgPromise((resolve) => resolve(value));
  }
  then(func) {
    return new _AgPromise((resolve) => {
      if (this.status === 1 /* RESOLVED */) {
        resolve(func(this.resolution));
      } else {
        this.waiters.push((value) => resolve(func(value)));
      }
    });
  }
  onDone(value) {
    this.status = 1 /* RESOLVED */;
    this.resolution = value;
    for (const waiter of this.waiters) {
      waiter(value);
    }
  }
  onReject(_) {
  }
};

// packages/ag-stack/src/constants/direction.ts
var Direction = /* @__PURE__ */ ((Direction2) => {
  Direction2[Direction2["Vertical"] = 0] = "Vertical";
  Direction2[Direction2["Horizontal"] = 1] = "Horizontal";
  return Direction2;
})(Direction || {});

// packages/ag-stack/src/core/agAbstractBean.ts
var DESTROYED_EVENT = { type: "destroyed" };
var AgAbstractBean = class {
  constructor() {
    // The base reads the kernel keys whatever a bean declared, so they are never narrowed away. Picked
    // from the host's collection, which may type them more narrowly than the stack does.
    this.beans = null;
    this.gos = null;
    this.eventSvc = null;
    /** Indicates whether the bean has been destroyed */
    this.destroyed = false;
    this.localEventService = null;
    // Cold — touched only on bean creation / destruction.
    this.destroyFunctions = null;
    this.propertyListenerId = 0;
    // Enable multiple grid properties to be updated together by the user but only trigger shared logic once.
    // Closely related to logic in GridOptionsUtils.ts _processOnChange
    // Lazy — most beans never register grouped property listeners, so the lookup object is allocated on first use.
    this.lastChangeSetIdLookup = null;
  }
  preWireBeans(beans) {
    this.beans = beans;
    this.gos = beans.gos;
    this.eventSvc = beans.eventSvc;
  }
  destroy() {
    const destroyFunctions = this.destroyFunctions;
    if (destroyFunctions) {
      for (let i = 0; i < destroyFunctions.length; i++) {
        destroyFunctions[i]();
      }
      destroyFunctions.length = 0;
    }
    this.destroyed = true;
    this.dispatchLocalEvent(DESTROYED_EVENT);
  }
  /** Add a local event listener against this BeanStub */
  addEventListener(eventType, listener, async) {
    let localEventService = this.localEventService;
    if (!localEventService) {
      localEventService = new LocalEventService();
      this.localEventService = localEventService;
    }
    localEventService.addEventListener(eventType, listener, async);
  }
  /** Remove a local event listener from this BeanStub */
  removeEventListener(eventType, listener, async) {
    this.localEventService?.removeEventListener(eventType, listener, async);
  }
  dispatchLocalEvent(event) {
    this.localEventService?.dispatchEvent(event);
  }
  addManagedEventListeners(handlers) {
    return this._setupListeners(this.eventSvc, handlers);
  }
  addManagedListeners(object, handlers, optionsForEvent) {
    return this._setupListeners(object, handlers, optionsForEvent);
  }
  _setupListeners(object, handlers, optionsForEvent) {
    const destroyFuncs = [];
    const keys = Object.keys(handlers);
    for (let i = 0, len = keys.length; i < len; ++i) {
      const k = keys[i];
      const handler = handlers[k];
      if (handler) {
        destroyFuncs.push(this._setupListener(object, k, handler, optionsForEvent?.(k)));
      }
    }
    return destroyFuncs;
  }
  _setupListener(object, event, listener, options) {
    if (this.destroyed) {
      return () => null;
    }
    let destroyFunc;
    if (isAgEventEmitter(object)) {
      object.__addEventListener(event, listener);
      destroyFunc = () => {
        object.__removeEventListener(event, listener);
        return null;
      };
    } else {
      const objIsEventService = isEventService(object);
      if (objIsEventService) {
        object.addListener(event, listener);
      } else if (options) {
        object.addEventListener(event, listener, options);
      } else {
        object.addEventListener(event, listener);
      }
      destroyFunc = objIsEventService ? () => {
        object.removeListener(event, listener);
        return null;
      } : () => {
        object.removeEventListener(event, listener);
        return null;
      };
    }
    return this.registerDestroyFunc(destroyFunc);
  }
  /**
   * Setup a managed property listener for the given property.
   * However, stores the destroy function in the beanStub so that if this bean
   * is a component the destroy function will be called when the component is destroyed
   * as opposed to being cleaned up only when the properties service is destroyed.
   */
  setupPropertyListener(event, listener) {
    const { gos } = this;
    gos.addPropertyEventListener(event, listener);
    const destroyFunc = () => {
      gos.removePropertyEventListener(event, listener);
      return null;
    };
    return this.registerDestroyFunc(destroyFunc);
  }
  /**
   * Setup a managed property listener for the given GridOption property.
   * @param event GridOption property to listen to changes for.
   * @param listener Listener to run when property value changes
   */
  addManagedPropertyListener(event, listener) {
    if (this.destroyed) {
      return () => null;
    }
    return this.setupPropertyListener(event, listener);
  }
  /**
   * Setup managed property listeners for the given set of GridOption properties.
   * The listener will be run if any of the property changes but will only run once if
   * multiple of the properties change within the same framework lifecycle event.
   * Works on the basis that GridOptionsService updates all properties *before* any property change events are fired.
   * @param events Array of GridOption properties to listen for changes too.
   * @param listener Shared listener to run if any of the properties change
   */
  addManagedPropertyListeners(events, listener) {
    if (this.destroyed) {
      return;
    }
    const eventsKey = events.join("-") + this.propertyListenerId++;
    const wrappedListener = (event) => {
      const changeSet = event.changeSet;
      if (changeSet) {
        let lookup = this.lastChangeSetIdLookup;
        if (!lookup) {
          lookup = {};
          this.lastChangeSetIdLookup = lookup;
        }
        if (changeSet.id === lookup[eventsKey]) {
          return;
        }
        lookup[eventsKey] = changeSet.id;
      }
      const propertiesChangeEvent = {
        type: "propertyChanged",
        changeSet,
        source: event.source
      };
      listener(propertiesChangeEvent);
    };
    for (let i = 0, len = events.length; i < len; ++i) {
      this.setupPropertyListener(events[i], wrappedListener);
    }
  }
  // Prototype method, not a per-instance arrow — never invoked detached, so binding per bean only wastes memory.
  isAlive() {
    return !this.destroyed;
  }
  getLocaleTextFunc() {
    return _getLocaleTextFunc(this.beans.localeSvc);
  }
  // Lazy — most beans never register a destroy func, so the array is allocated on first push.
  pushDestroyFunc(destroyFunc) {
    const destroyFunctions = this.destroyFunctions;
    if (destroyFunctions) {
      destroyFunctions.push(destroyFunc);
    } else {
      this.destroyFunctions = [destroyFunc];
    }
  }
  /** Register a destroy func and return an unregister callback that removes it if called before destroy. */
  registerDestroyFunc(destroyFunc) {
    this.pushDestroyFunc(destroyFunc);
    return () => {
      destroyFunc();
      const destroyFunctions = this.destroyFunctions;
      if (destroyFunctions) {
        _removeFromArray(destroyFunctions, destroyFunc);
      }
      return null;
    };
  }
  addDestroyFunc(func) {
    if (this.destroyed) {
      func();
    } else {
      this.pushDestroyFunc(func);
    }
  }
  /** doesn't throw an error if `bean` is undefined */
  createOptionalManagedBean(bean, context) {
    return bean ? this.createManagedBean(bean, context) : void 0;
  }
  createManagedBean(bean, context) {
    const res = this.createBean(bean, context);
    this.addDestroyFunc(this.destroyBean.bind(this, bean, context));
    return res;
  }
  createBean(bean, context, afterPreCreateCallback) {
    return (context ?? this.beans.context).createBean(bean, afterPreCreateCallback);
  }
  /**
   * Destroys a bean and returns undefined to support destruction and clean up in a single line.
   * this.dateComp = this.context.destroyBean(this.dateComp);
   */
  destroyBean(bean, context) {
    return (context ?? this.beans.context).destroyBean(bean);
  }
  /**
   * Destroys an array of beans and returns an empty array to support destruction and clean up in a single line.
   * this.dateComps = this.context.destroyBeans(this.dateComps);
   */
  destroyBeans(beans, context) {
    return (context ?? this.beans.context).destroyBeans(beans);
  }
};
AgAbstractBean.prototype.__v_skip = true;
function isAgEventEmitter(object) {
  return object.__addEventListener !== void 0;
}
function isEventService(object) {
  return object.eventServiceType === "global";
}

// packages/ag-stack/src/core/containerInstanceId.ts
var nextInstanceId = 1;
function _nextContainerInstanceId() {
  return nextInstanceId++;
}

// packages/ag-stack/src/core/agBeanGraph.ts
var owningGraph = /* @__PURE__ */ new WeakMap();
function initBeans(instances, beansFor, afterPreCreateCallback) {
  for (const instance of instances) {
    const view = beansFor(instance);
    instance.preWireBeans?.(view);
    instance.wireBeans?.(view);
  }
  for (const instance of instances) {
    instance.preConstruct?.();
  }
  if (afterPreCreateCallback) {
    for (const instance of instances) {
      afterPreCreateCallback(instance);
    }
  }
  for (const instance of instances) {
    instance.postConstruct?.();
  }
}
function createBeanGraph({
  id,
  beans,
  kernel = {},
  destroyCallback
}) {
  const self = { id };
  let built = { ...kernel };
  const kernelBeans = /* @__PURE__ */ new Map();
  for (const key of Object.keys(built)) {
    const bean = built[key];
    if (bean?.beanName == null) {
      continue;
    }
    if (bean.beanName !== key) {
      throw new Error(`AG Stack: the ${id} graph was given '${bean.beanName}' under the kernel key '${key}'.`);
    }
    if (bean.deps?.length || bean.optionalDeps?.length) {
      throw new Error(
        `AG Stack: '${key}' is a kernel bean in the ${id} graph and cannot declare dependencies; it is built before anything else.`
      );
    }
    kernelBeans.set(key, bean);
  }
  const kernelKeys = Object.keys(kernel);
  const owned = /* @__PURE__ */ new Map();
  for (const bean of beans) {
    const { beanName } = bean;
    if (!beanName) {
      throw new Error(`AG Stack: a bean registered in the ${id} graph has no beanName.`);
    }
    if (owned.has(beanName) || kernelBeans.has(beanName)) {
      throw new Error(`AG Stack: the ${id} graph registered two beans named '${beanName}'.`);
    }
    owned.set(beanName, bean);
  }
  const requireDeps = (beanName, deps, available) => {
    for (const dep of deps ?? []) {
      if (!available(dep)) {
        throw new Error(
          `AG Stack: '${beanName}' in the ${id} graph depends on '${dep}', which is not available here.`
        );
      }
    }
  };
  const isAvailable = (dep) => dep === "context" || owned.has(dep) || built[dep] !== void 0;
  for (const bean of owned.values()) {
    requireDeps(bean.beanName, bean.deps, isAvailable);
  }
  const order = [...kernelBeans.keys(), ...sortTopologically(owned, id)];
  const all = new Map([...kernelBeans, ...owned]);
  const assertUnowned = (name, bean) => {
    const owner = owningGraph.get(bean);
    if (owner !== void 0) {
      throw new Error(
        `AG Stack: '${name}' already belongs to the ${owner.id} graph and cannot also be built by the ${id} graph.`
      );
    }
  };
  for (const [name, bean] of all) {
    assertUnowned(name, bean);
  }
  for (const bean of all.values()) {
    owningGraph.set(bean, self);
  }
  let destroyed = false;
  const createIn = (bean, afterPreCreateCallback) => {
    const { beanName = "(runtime bean)", deps, optionalDeps } = bean;
    assertUnowned(beanName, bean);
    requireDeps(beanName, deps, isAvailable);
    initBeans([bean], () => viewFor({ deps, optionalDeps }, built), afterPreCreateCallback);
    return bean;
  };
  const viewFor = (bean, source) => {
    const { deps, optionalDeps } = bean;
    if (!deps?.length && !optionalDeps?.length) {
      return source;
    }
    const view = {};
    for (const key of kernelKeys) {
      view[key] = source[key];
    }
    for (const dep of deps ?? []) {
      view[dep] = source[dep];
    }
    for (const dep of optionalDeps ?? []) {
      if (source[dep] !== void 0) {
        view[dep] = source[dep];
      }
    }
    view.context = source.context;
    return view;
  };
  const teardown = (started2) => {
    destroyed = true;
    for (let i = started2.length - 1; i >= 0; --i) {
      started2[i].destroy?.();
    }
    built = {};
    all.clear();
    owned.clear();
    kernelBeans.clear();
    instances.length = 0;
    destroyCallback?.();
  };
  const destroyOne = (bean) => {
    if (bean == null) {
      return;
    }
    const owner = owningGraph.get(bean);
    if (owner !== void 0 && owner !== self) {
      const { beanName = "(runtime bean)" } = bean;
      throw new Error(
        `AG Stack: '${beanName}' belongs to the ${owner.id} graph and cannot be destroyed by the ${id} graph.`
      );
    }
    bean.destroy?.();
  };
  const instances = order.map((name) => all.get(name));
  const graph = {
    get beans() {
      return built;
    },
    order,
    instanceId: _nextContainerInstanceId(),
    getBeans: () => built,
    getBean: (name) => built[name],
    getId: () => id,
    isDestroyed: () => destroyed,
    createBean: (bean, afterPreCreateCallback) => createIn(bean, afterPreCreateCallback),
    destroyBean(bean) {
      destroyOne(bean);
      return void 0;
    },
    destroyBeans(list) {
      for (const bean of list ?? []) {
        destroyOne(bean);
      }
      return [];
    },
    destroy() {
      if (!destroyed) {
        teardown(instances);
      }
    }
  };
  built.context ?? (built.context = graph);
  for (const bean of instances) {
    built[bean.beanName] = bean;
  }
  const eachLiveBean = (step) => {
    for (const bean of instances) {
      if (destroyed) {
        return;
      }
      step(bean);
    }
  };
  const started = [];
  try {
    eachLiveBean((bean) => {
      const view = viewFor(bean, built);
      started.push(bean);
      bean.preWireBeans?.(view);
      bean.wireBeans?.(view);
    });
    eachLiveBean((bean) => bean.preConstruct?.());
    eachLiveBean((bean) => bean.postConstruct?.());
  } catch (e) {
    if (!destroyed) {
      teardown(started);
    }
    throw e;
  }
  return graph;
}
function sortTopologically(owned, id) {
  const order = [];
  const settled = /* @__PURE__ */ new Set();
  const onPath = /* @__PURE__ */ new Set();
  const visit = (name, path) => {
    if (settled.has(name)) {
      return;
    }
    if (onPath.has(name)) {
      const cycle = [...path.slice(path.indexOf(name)), name].join(" -> ");
      throw new Error(`AG Stack: the ${id} graph has a dependency cycle: ${cycle}.`);
    }
    const bean = owned.get(name);
    if (bean == null) {
      return;
    }
    onPath.add(name);
    path.push(name);
    for (const dep of bean.deps ?? []) {
      visit(dep, path);
    }
    for (const dep of bean.optionalDeps ?? []) {
      visit(dep, path);
    }
    path.pop();
    onPath.delete(name);
    settled.add(name);
    order.push(name);
  };
  for (const name of owned.keys()) {
    visit(name, []);
  }
  return order;
}

// packages/ag-stack/src/core/agBeanList.ts
function createBeanList(sources, first = [], last = []) {
  const byName = /* @__PURE__ */ new Map();
  for (const source of sources) {
    for (const BeanClass of source.beans ?? []) {
      const instance = new BeanClass();
      if (!instance.beanName) {
        console.error(`Bean ${BeanClass.name} is missing beanName`);
        continue;
      }
      byName.set(instance.beanName, instance);
    }
  }
  const take = (names) => {
    const taken = [];
    for (const name of names) {
      const instance = byName.get(name);
      if (instance !== void 0) {
        taken.push(instance);
        byName.delete(name);
      }
    }
    return taken;
  };
  const head = take(first);
  const tail = take(last);
  return [...head, ...byName.values(), ...tail];
}

// packages/ag-stack/src/interfaces/agComponent.ts
var RefPlaceholder = null;
function _isComponent(item) {
  return typeof item?.getGui === "function";
}

// packages/ag-stack/src/rendering/cssClassManager.ts
var CssClassManager = class {
  constructor(getGui) {
    // to minimise DOM hits, we only apply CSS classes if they have changed. as adding a CSS class that is already
    // there, or removing one that wasn't present, all takes CPU.
    this.cssClassStates = {};
    this.getGui = getGui;
  }
  toggleCss(className, addOrRemove) {
    if (!className) {
      return;
    }
    if (className.includes(" ")) {
      const list = (className || "").split(" ");
      if (list.length > 1) {
        for (const cls of list) {
          this.toggleCss(cls, addOrRemove);
        }
        return;
      }
    }
    const updateNeeded = this.cssClassStates[className] !== addOrRemove;
    if (updateNeeded && className.length) {
      this.getGui()?.classList.toggle(className, addOrRemove);
      this.cssClassStates[className] = addOrRemove;
    }
  }
};

// packages/ag-stack/src/core/agAbstractComponent.ts
var compIdSequence = 0;
var AgAbstractComponent = class extends AgAbstractBean {
  constructor(elementParams, componentSelectors) {
    super();
    this.suppressDataRefValidation = false;
    // if false, then CSS class "ag-hidden" is applied, which sets "display: none"
    this.displayed = true;
    // if false, then CSS class "ag-invisible" is applied, which sets "visibility: hidden"
    this.visible = true;
    // unique id for this row component. this is used for getting a reference to the HTML dom.
    // we cannot use the RowNode id as this is not unique (due to animation, old rows can be lying
    // around as we create a new rowComp instance for the same row node).
    this.compId = compIdSequence++;
    this.cssManager = new CssClassManager(() => this.eGui);
    this.componentSelectors = new Map((componentSelectors ?? []).map((comp) => [comp.selector, comp]));
    if (elementParams) {
      this.setTemplate(elementParams);
    }
  }
  preConstruct() {
    this.wireTemplate(this.getGui());
    this.addGlobalCss();
  }
  /** Also accepts `BaseEvents` handlers, which a generic component cannot name through `TGlobalEvents`. */
  addManagedEventListeners(handlers) {
    return super.addManagedEventListeners(handlers);
  }
  wireTemplate(element, paramsMap) {
    if (element && this.gos) {
      this.applyElementsToComponent(element);
      this.createChildComponentsFromTags(element, paramsMap);
    }
  }
  getCompId() {
    return this.compId;
  }
  getDataRefAttribute(element) {
    if (element.getAttribute) {
      return element.getAttribute(DataRefAttribute);
    }
    return null;
  }
  applyElementsToComponent(element, elementRef, paramsMap, newComponent = null) {
    if (elementRef === void 0) {
      elementRef = this.getDataRefAttribute(element);
    }
    if (elementRef) {
      const current = this[elementRef];
      if (current === RefPlaceholder) {
        this[elementRef] = newComponent ?? element;
      } else {
        const usedAsParamRef = paramsMap?.[elementRef];
        if (!this.suppressDataRefValidation && !usedAsParamRef) {
          throw new Error(`data-ref: ${elementRef} on ${this.constructor.name} with ${current}`);
        }
      }
    }
  }
  // for registered components only, eg creates AgCheckbox instance from ag-checkbox HTML tag
  createChildComponentsFromTags(parentNode, paramsMap) {
    const childNodeList = [];
    for (const childNode of parentNode.childNodes ?? []) {
      childNodeList.push(childNode);
    }
    for (const childNode of childNodeList) {
      if (!(childNode instanceof HTMLElement)) {
        continue;
      }
      const childComp = this.createComponentFromElement(
        childNode,
        (childComp2) => {
          const childGui = childComp2.getGui();
          if (childGui) {
            for (const attr of childNode.attributes ?? []) {
              childGui.setAttribute(attr.name, attr.value);
            }
          }
        },
        paramsMap
      );
      if (childComp) {
        if (childComp.addItems && childNode.children.length) {
          this.createChildComponentsFromTags(childNode, paramsMap);
          const items = Array.prototype.slice.call(childNode.children);
          childComp.addItems(items);
        }
        this.swapComponentForNode(childComp, parentNode, childNode);
      } else if (childNode.childNodes) {
        this.createChildComponentsFromTags(childNode, paramsMap);
      }
    }
  }
  createComponentFromElement(element, afterPreCreateCallback, paramsMap) {
    const key = element.nodeName;
    const elementRef = this.getDataRefAttribute(element);
    const isAgGridComponent = key.indexOf("AG-") === 0;
    const componentSelector = isAgGridComponent ? this.componentSelectors.get(key) : null;
    let newComponent = null;
    if (componentSelector) {
      const componentParams = paramsMap && elementRef ? paramsMap[elementRef] : void 0;
      newComponent = new componentSelector.component(componentParams);
      newComponent.setParentComponent(
        this
      );
      this.createBean(newComponent, null, afterPreCreateCallback);
    } else if (isAgGridComponent) {
      throw new Error(`selector: ${key}`);
    }
    this.applyElementsToComponent(element, elementRef, paramsMap, newComponent);
    return newComponent;
  }
  swapComponentForNode(newComponent, parentNode, childNode) {
    const eComponent = newComponent.getGui();
    childNode.replaceWith(eComponent);
    parentNode.insertBefore(document.createComment(childNode.nodeName), eComponent);
    this.addDestroyFunc(this.destroyBean.bind(this, newComponent));
  }
  activateTabIndex(elements, overrideTabIndex) {
    const tabIndex = overrideTabIndex ?? this.gos.get("tabIndex");
    if (!elements) {
      elements = [];
    }
    if (!elements.length) {
      elements.push(this.getGui());
    }
    for (const el of elements) {
      el.setAttribute("tabindex", tabIndex.toString());
    }
  }
  setTemplate(elementParams, componentSelectors, paramsMap) {
    this.setTemplateFromElement(_createAgElement(elementParams), componentSelectors, paramsMap);
  }
  setTemplateFromElement(element, components, paramsMap, suppressDataRefValidation = false) {
    this.eGui = element;
    this.suppressDataRefValidation = suppressDataRefValidation;
    if (components) {
      for (let i = 0; i < components.length; i++) {
        const component = components[i];
        this.componentSelectors.set(component.selector, component);
      }
    }
    this.wireTemplate(element, paramsMap);
  }
  getGui() {
    return this.eGui;
  }
  getFocusableElement() {
    return this.eGui;
  }
  getAriaElement() {
    return this.getFocusableElement();
  }
  setParentComponent(component) {
    this.parentComponent = component;
  }
  getParentComponent() {
    return this.parentComponent;
  }
  // this method is for older code, that wants to provide the gui element,
  // it is not intended for this to be in ag-Stack
  setGui(eGui) {
    this.eGui = eGui;
  }
  queryForHtmlElement(cssSelector) {
    return this.eGui.querySelector(cssSelector);
  }
  getContainerAndElement(newChild, container) {
    let parent = container;
    if (newChild == null) {
      return null;
    }
    if (!parent) {
      parent = this.eGui;
    }
    if (_isNodeOrElement(newChild)) {
      return {
        element: newChild,
        parent
      };
    }
    return {
      element: newChild.getGui(),
      parent
    };
  }
  prependChild(newChild, container) {
    const { element, parent } = this.getContainerAndElement(newChild, container) || {};
    if (!element || !parent) {
      return;
    }
    parent.prepend(element);
  }
  appendChild(newChild, container) {
    const { element, parent } = this.getContainerAndElement(newChild, container) || {};
    if (!element || !parent) {
      return;
    }
    parent.appendChild(element);
  }
  isDisplayed() {
    return this.displayed;
  }
  setVisible(visible, options = {}) {
    if (visible !== this.visible) {
      this.visible = visible;
      const { skipAriaHidden } = options;
      _setVisible(this.eGui, visible, { skipAriaHidden });
    }
  }
  setDisplayed(displayed, options = {}) {
    if (displayed !== this.displayed) {
      this.displayed = displayed;
      const { skipAriaHidden } = options;
      _setDisplayed(this.eGui, displayed, { skipAriaHidden });
      const event = {
        type: "displayChanged",
        visible: this.displayed
      };
      this.dispatchLocalEvent(event);
    }
  }
  destroy() {
    if (this.parentComponent) {
      this.parentComponent = void 0;
    }
    super.destroy();
  }
  addGuiEventListener(event, listener, options) {
    this.eGui.addEventListener(event, listener, options);
    this.addDestroyFunc(() => this.eGui.removeEventListener(event, listener));
  }
  addCss(className) {
    this.cssManager.toggleCss(className, true);
  }
  removeCss(className) {
    this.cssManager.toggleCss(className, false);
  }
  toggleCss(className, addOrRemove) {
    this.cssManager.toggleCss(className, addOrRemove);
  }
  registerCSS(css) {
    if (this.css === globalCssAdded) {
      this.css = [css];
      this.addGlobalCss();
    } else {
      this.css || (this.css = []);
      this.css.push(css);
    }
  }
  addGlobalCss() {
    if (Array.isArray(this.css)) {
      const debugId = "component-" + Object.getPrototypeOf(this)?.constructor?.name;
      for (const css of this.css ?? []) {
        this.beans.environment.addGlobalCSS(css, debugId);
      }
    }
    this.css = globalCssAdded;
  }
};
var globalCssAdded = /* @__PURE__ */ Symbol();

// packages/ag-stack/src/utils/error.ts
function _throwErrors(errors) {
  if (errors.length === 1) {
    throw errors[0];
  }
  if (errors.length > 1) {
    throw new AggregateError(errors);
  }
}

// packages/ag-stack/src/core/agContext.ts
var AgContext = class {
  constructor(params) {
    this.beans = {};
    this.createdBeans = [];
    this.destroyed = false;
    this.instanceId = _nextContainerInstanceId();
    if (!params?.beanClasses) {
      return;
    }
    this.beanDestroyComparator = params.beanDestroyComparator;
    this.init(params);
  }
  init(params) {
    this.id = params.id;
    this.beans.context = this;
    this.destroyCallback = params.destroyCallback;
    for (const beanName of Object.keys(params.providedBeanInstances)) {
      this.beans[beanName] = params.providedBeanInstances[beanName];
    }
    for (const BeanClass of params.beanClasses) {
      const instance = new BeanClass();
      if (instance.beanName) {
        this.beans[instance.beanName] = instance;
      } else {
        console.error(`Bean ${BeanClass.name} is missing beanName`);
      }
      this.createdBeans.push(instance);
    }
    for (const beanFunc of params.derivedBeans ?? []) {
      const { beanName, bean } = beanFunc(this);
      this.beans[beanName] = bean;
      this.createdBeans.push(bean);
    }
    if (params.beanInitComparator) {
      this.createdBeans.sort(params.beanInitComparator);
    }
    this.initBeans(this.createdBeans);
  }
  getBeanInstances() {
    return Object.values(this.beans);
  }
  createBean(bean, afterPreCreateCallback) {
    this.initBeans([bean], afterPreCreateCallback);
    return bean;
  }
  initBeans(beanInstances, afterPreCreateCallback) {
    const beans = this.beans;
    for (const instance of beanInstances) {
      instance.preWireBeans?.(beans);
      instance.wireBeans?.(beans);
    }
    for (const instance of beanInstances) {
      instance.preConstruct?.();
    }
    if (afterPreCreateCallback) {
      beanInstances.forEach(afterPreCreateCallback);
    }
    for (const instance of beanInstances) {
      instance.postConstruct?.();
    }
  }
  getBeans() {
    return this.beans;
  }
  getBean(name) {
    return this.beans[name];
  }
  getId() {
    return this.id;
  }
  destroy(errors) {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    const beanInstances = this.getBeanInstances();
    if (this.beanDestroyComparator) {
      beanInstances.sort(this.beanDestroyComparator);
    }
    const beanErrors = errors ?? [];
    for (let i = 0, len = beanInstances.length; i < len; ++i) {
      try {
        this.destroyBean(beanInstances[i]);
      } catch (error) {
        beanErrors.push(error);
      }
    }
    this.beans = {};
    this.createdBeans = [];
    this.destroyCallback?.();
    if (!errors) {
      _throwErrors(beanErrors);
    }
  }
  /**
   * Destroys a bean and returns undefined to support destruction and clean up in a single line.
   * this.dateComp = this.context.destroyBean(this.dateComp);
   */
  destroyBean(bean) {
    bean?.destroy?.();
  }
  /**
   * Destroys an array of beans and returns an empty array to support destruction and clean up in a single line.
   * this.dateComps = this.context.destroyBeans(this.dateComps);
   */
  destroyBeans(beans) {
    if (beans) {
      for (let i = 0; i < beans.length; i++) {
        this.destroyBean(beans[i]);
      }
    }
    return [];
  }
  isDestroyed() {
    return this.destroyed;
  }
};

// packages/ag-stack/src/utils/componentInstanceGuard.ts
var ComponentInstanceGuard = class {
  constructor() {
    this.nextId = 0;
    this.invalidatedUpTo = 0;
  }
  /** Claim for a component that replaces any previous one: earlier claims stop being current. */
  claim() {
    this.invalidatedUpTo = this.nextId;
    return this.provisionalClaim();
  }
  /**
   * Claim issued before knowing whether the previous component survives (e.g. an in-place refresh).
   * Earlier claims stay current until `supersede()` or `invalidate()`.
   */
  provisionalClaim() {
    const id = ++this.nextId;
    return { isCurrent: () => id > this.invalidatedUpTo };
  }
  /** Invalidate every claim except the most recently issued one. */
  supersede() {
    this.invalidatedUpTo = Math.max(this.invalidatedUpTo, this.nextId - 1);
  }
  /** Invalidate every claim issued so far. */
  invalidate() {
    this.invalidatedUpTo = this.nextId;
  }
};

// packages/ag-stack/src/core/agInnerComponentFeature.ts
var AgInnerComponentFeature = class extends AgAbstractBean {
  constructor(eTarget, host) {
    super();
    this.eTarget = eTarget;
    this.host = host;
    this.comp = null;
    this.compClass = null;
    this.pendingClaim = null;
    this.guard = new ComponentInstanceGuard();
  }
  hasComponent() {
    return this.comp != null;
  }
  isPending() {
    return this.pendingClaim?.isCurrent() ?? false;
  }
  refresh() {
    const host = this.host;
    const details = host.getDetails();
    if (!details) {
      this.destroyComp();
      host.renderFallback();
      return;
    }
    if (host.recreateOnRefresh) {
      this.destroyComp();
    } else if (this.refreshComp(details)) {
      this.guard.invalidate();
      return;
    }
    if (this.comp == null) {
      this.renderWhileLoading();
    }
    this.createComp(details);
  }
  /** Refreshes without creating or removing a component; false when only that would show the current details. */
  refreshInPlace() {
    if (this.isPending()) {
      return false;
    }
    const details = this.host.getDetails();
    if (details) {
      return this.refreshComp(details);
    }
    if (this.comp != null) {
      return false;
    }
    this.host.renderFallback();
    return true;
  }
  refreshComp(details) {
    const comp = this.comp;
    return comp != null && this.compClass === details.componentClass && comp.refresh?.(details.params) === true;
  }
  renderWhileLoading() {
    const host = this.host;
    if (host.renderWhileLoading) {
      host.renderWhileLoading();
      return;
    }
    this.eTarget.replaceChildren();
  }
  createComp(details) {
    this.host.beforeCreate?.();
    const claim = this.guard.claim();
    this.pendingClaim = claim;
    details.newAgStackInstance().then((comp) => {
      if (!claim.isCurrent() || !this.isAlive()) {
        this.destroyBean(comp);
        return;
      }
      this.pendingClaim = null;
      if (comp == null) {
        return;
      }
      const oldComp = this.comp;
      this.comp = comp;
      this.compClass = details.componentClass;
      this.attach(comp.getGui());
      this.destroyBean(oldComp);
    });
  }
  attach(gui) {
    const host = this.host;
    if (host.attach) {
      host.attach(gui);
      return;
    }
    const eTarget = this.eTarget;
    eTarget.replaceChildren();
    if (gui != null) {
      eTarget.appendChild(gui);
    }
  }
  destroyComp() {
    this.guard.invalidate();
    this.comp = this.destroyBean(this.comp) ?? null;
    this.compClass = null;
  }
  destroy() {
    this.destroyComp();
    super.destroy();
  }
};

// packages/ag-stack/src/utils/debounce.ts
function _debounce(bean, func, delay) {
  let timeout;
  return function(...args) {
    const context = this;
    clearTimeout(timeout);
    timeout = setTimeout(function() {
      if (bean.isAlive()) {
        func.apply(context, args);
      }
    }, delay);
    return timeout;
  };
}

// packages/ag-stack/src/core/baseAriaAnnouncementService.ts
var ANNOUNCE_DEBOUNCE = FAST_TEST_TIMINGS ? 0 : 200;
var ANNOUNCE_REPEAT_DELAY = FAST_TEST_TIMINGS ? 0 : 50;
var isBlankAnnouncement = (value) => value.replace(/[ .]/g, "") === "";
var BaseAriaAnnouncementService = class extends AgAbstractBean {
  constructor() {
    super();
    this.beanName = "ariaAnnounce";
    this.descriptionContainer = null;
    this.pendingAnnouncements = /* @__PURE__ */ new Map();
    // outlives the queue so a same-key update can cancel a value already waiting for its delayed DOM write.
    this.announcementGenerations = /* @__PURE__ */ new Map();
    this.lastAnnouncement = "";
    this.updateAnnouncement = _debounce(this, this.updateAnnouncement.bind(this), ANNOUNCE_DEBOUNCE);
  }
  setDescriptionContainer(div) {
    this.descriptionContainer = div;
    _setAriaLive(div, "polite");
    _setAriaRelevant(div, "additions text");
    _setAriaAtomic(div, true);
    this.updateAnnouncement();
  }
  /**
   * @param key used for debouncing calls
   */
  announceValue(value, key) {
    const generation = (this.announcementGenerations.get(key) ?? 0) + 1;
    this.announcementGenerations.set(key, generation);
    this.pendingAnnouncements.set(key, { generation, value });
    this.updateAnnouncement();
  }
  /** Drops the key's announcement if not yet delivered, leaving what was last announced untouched. */
  cancelAnnouncement(key) {
    this.announcementGenerations.set(key, (this.announcementGenerations.get(key) ?? 0) + 1);
    this.pendingAnnouncements.delete(key);
  }
  updateAnnouncement() {
    if (!this.descriptionContainer || !this.pendingAnnouncements.size) {
      return;
    }
    const announcements = Array.from(this.pendingAnnouncements, ([key, announcement]) => ({
      ...announcement,
      key
    }));
    this.pendingAnnouncements.clear();
    this.descriptionContainer.textContent = "";
    setTimeout(() => {
      const current = announcements.filter(
        ({ generation, key }) => this.announcementGenerations.get(key) === generation
      );
      if (!current.length) {
        return;
      }
      const separator = _getLocaleTextFunc(this.beans?.localeSvc)("ariaAnnouncementSeparator", ". ");
      this.handleAnnouncementUpdate(
        current.map(({ value }) => value).filter((value) => !isBlankAnnouncement(value)).join(separator)
      );
    }, ANNOUNCE_REPEAT_DELAY);
  }
  handleAnnouncementUpdate(value) {
    if (!this.isAlive() || !this.descriptionContainer) {
      return;
    }
    let valueToAnnounce = value;
    if (valueToAnnounce == null || isBlankAnnouncement(valueToAnnounce)) {
      this.lastAnnouncement = "";
      return;
    }
    if (this.lastAnnouncement === valueToAnnounce) {
      valueToAnnounce = `${valueToAnnounce}\u200B`;
    }
    this.lastAnnouncement = valueToAnnounce;
    this.descriptionContainer.textContent = valueToAnnounce;
  }
  destroy() {
    super.destroy();
    this.descriptionContainer = null;
    this.pendingAnnouncements.clear();
    this.announcementGenerations.clear();
  }
};

// packages/ag-stack/src/theming/styledRoot.ts
function _initDetachedStyledRoot(env, child) {
  return initStyledRootElements(env, child);
}
function _initStyledRoot(env, parent, child, withoutTooltipSources) {
  const [outer, destroy] = initStyledRootElements(env, child, parent, withoutTooltipSources);
  return () => {
    destroy();
    outer.remove();
  };
}
function initStyledRootElements(env, child, parent, withoutTooltipSources) {
  const [outer, inner] = _createStyledRootElements();
  inner.appendChild(child);
  const removeTheme = _initStyledRootFromInnerOfThreeElements(env, inner);
  parent?.appendChild(outer);
  const removeRoute = withoutTooltipSources ? void 0 : env.addDetachedRoot(outer);
  if (!removeRoute) {
    return [outer, removeTheme];
  }
  return [
    outer,
    () => {
      removeRoute();
      removeTheme();
    }
  ];
}
function _createStyledRootElements() {
  const el = { tag: "div", cls: "ag-styled-root" };
  const outer = _createAgElement({ ...el, children: [{ ...el, children: [el] }] });
  return [outer, outer.firstElementChild.firstElementChild];
}
function _initStyledRootFromInnerOfThreeElements(env, inner, postApplyClasses, hasAncestorStyledRoot, legacyThemeClassesInherited) {
  const middle = inner.parentElement;
  const outer = middle.parentElement;
  const applyClasses = () => {
    const [inheritClass, applyClass, directionClass] = env.getStyledRootClasses(
      hasAncestorStyledRoot,
      legacyThemeClassesInherited
    );
    outer.className = ["ag-styled-root", inheritClass].join(" ");
    middle.className = ["ag-styled-root", applyClass].join(" ");
    inner.className = ["ag-styled-root", directionClass].join(" ");
    postApplyClasses?.();
  };
  applyClasses();
  return env.onThemeChanged(applyClasses);
}

// packages/ag-stack/src/core/baseDragAndDropService.ts
var BaseDragAndDropService = class extends AgAbstractBean {
  constructor() {
    super(...arguments);
    this.beanName = "dragAndDrop";
    this.dragSourceAndParamsList = [];
    this.dragItem = null;
    this.dragInitialSourcePointerOffsetX = 0;
    this.dragInitialSourcePointerOffsetY = 0;
    this.lastMouseEvent = null;
    this.lastDraggingEvent = null;
    this.dragSource = null;
    this.dragImageCompPromise = null;
    this.dragImageComp = null;
    this.disconnect = null;
    this.dragImageLastIcon = void 0;
    this.dragImageLastLabel = void 0;
    this.dropTargets = [];
    this.externalDropZoneCount = 0;
    this.lastDropTarget = null;
  }
  addDragSource(dragSource, allowTouch = false) {
    const entry = {
      capturePointer: true,
      dragSource,
      eElement: dragSource.eElement,
      dragStartPixels: dragSource.dragStartPixels,
      onDragStart: (mouseEvent) => this.onDragStart(dragSource, mouseEvent),
      onDragStop: this.onDragStop.bind(this),
      onDragging: this.onDragging.bind(this),
      onDragCancel: this.onDragCancel.bind(this),
      includeTouch: allowTouch
    };
    this.dragSourceAndParamsList.push(entry);
    this.beans.dragSvc.addDragSource(entry);
  }
  setDragImageCompIcon(iconName, shake = false) {
    const component = this.dragImageComp;
    if (component && (shake || this.dragImageLastIcon !== iconName)) {
      this.dragImageLastIcon = iconName;
      component.setIcon(iconName, shake);
    }
  }
  removeDragSource(dragSource) {
    const { dragSourceAndParamsList, beans } = this;
    for (let i = 0, len = dragSourceAndParamsList.length; i < len; i++) {
      if (dragSourceAndParamsList[i].dragSource === dragSource) {
        const sourceAndParams = dragSourceAndParamsList[i];
        beans.dragSvc?.removeDragSource(sourceAndParams);
        dragSourceAndParamsList.splice(i, 1);
        break;
      }
    }
  }
  destroy() {
    const { dragSourceAndParamsList, dropTargets, beans } = this;
    const dragSvc = beans.dragSvc;
    for (const sourceAndParams of dragSourceAndParamsList) {
      dragSvc?.removeDragSource(sourceAndParams);
    }
    dragSourceAndParamsList.length = 0;
    dropTargets.length = 0;
    this.externalDropZoneCount = 0;
    this.clearDragAndDropProperties();
    super.destroy();
  }
  nudge() {
    const lastMouseEvent = this.lastMouseEvent;
    if (lastMouseEvent) {
      this.onDragging(lastMouseEvent, true);
    }
  }
  onDragStart(dragSource, mouseEvent) {
    this.lastMouseEvent = mouseEvent;
    this.dragSource = dragSource;
    this.dragItem = dragSource.getDragItem();
    const rect = dragSource.eElement.getBoundingClientRect();
    this.dragInitialSourcePointerOffsetX = mouseEvent.clientX - rect.left;
    this.dragInitialSourcePointerOffsetY = mouseEvent.clientY - rect.top;
    dragSource.onDragStarted?.();
    this.createAndUpdateDragImageComp(dragSource);
  }
  onDragStop(mouseEvent) {
    const { dragSource, lastDropTarget } = this;
    dragSource?.onDragStopped?.();
    if (lastDropTarget) {
      const dragEndEvent = this.dropTargetEvent(lastDropTarget, mouseEvent, false);
      lastDropTarget.onDragStop?.(dragEndEvent);
    }
    this.clearDragAndDropProperties();
  }
  onDragCancel() {
    const { dragSource, lastDropTarget, lastMouseEvent } = this;
    dragSource?.onDragCancelled?.();
    if (lastDropTarget && lastMouseEvent) {
      const dragCancelEvent = this.dropTargetEvent(lastDropTarget, lastMouseEvent, false);
      lastDropTarget.onDragCancel?.(dragCancelEvent);
    }
    this.clearDragAndDropProperties();
  }
  onDragging(mouseEvent, fromNudge = false) {
    this.positionDragImageComp(mouseEvent);
    const dropTarget = this.findCurrentDropTarget(mouseEvent);
    const { lastDropTarget, dragSource, dragItem } = this;
    let needUpdate = false;
    if (dropTarget !== lastDropTarget) {
      needUpdate = true;
      if (lastDropTarget) {
        const dragLeaveEvent = this.dropTargetEvent(lastDropTarget, mouseEvent, fromNudge);
        lastDropTarget.onDragLeave?.(dragLeaveEvent);
      }
      if (lastDropTarget !== null && !dropTarget) {
        this.handleExit(dragSource, dragItem);
      } else if (lastDropTarget === null && dropTarget) {
        this.handleEnter(dragSource, dragItem);
      }
      if (dropTarget) {
        const dragEnterEvent = this.dropTargetEvent(dropTarget, mouseEvent, fromNudge);
        dropTarget.onDragEnter?.(dragEnterEvent);
      }
      this.lastDropTarget = dropTarget;
    } else if (dropTarget) {
      const dragMoveEvent = this.dropTargetEvent(dropTarget, mouseEvent, fromNudge);
      dropTarget.onDragging?.(dragMoveEvent);
      if (dragMoveEvent?.changed) {
        needUpdate = true;
      }
    }
    this.lastMouseEvent = mouseEvent;
    if (needUpdate) {
      this.updateDragImageComp();
    }
  }
  clearDragAndDropProperties() {
    this.removeDragImageComp(this.dragImageComp);
    this.dragImageCompPromise = null;
    this.dragImageLastIcon = void 0;
    this.dragImageLastLabel = void 0;
    this.lastMouseEvent = null;
    this.lastDraggingEvent = null;
    this.lastDropTarget = null;
    this.dragItem = null;
    this.dragInitialSourcePointerOffsetX = 0;
    this.dragInitialSourcePointerOffsetY = 0;
    this.dragSource = null;
  }
  getAllContainersFromDropTarget(dropTarget) {
    const primaryContainer = dropTarget.getContainer();
    const secondaryContainers = dropTarget.getSecondaryContainers?.();
    const secondaryContainersLen = secondaryContainers?.length;
    if (!secondaryContainersLen) {
      return [[primaryContainer]];
    }
    const containers = new Array(secondaryContainersLen + 1);
    containers[0] = [primaryContainer];
    for (let i = 0; i < secondaryContainersLen; ++i) {
      containers[i + 1] = secondaryContainers[i];
    }
    return containers;
  }
  // checks if the mouse is on the drop target. it checks eContainer and eSecondaryContainers
  isMouseOnDropTarget(mouseEvent, dropTarget) {
    const allContainersFromDropTarget = this.getAllContainersFromDropTarget(dropTarget);
    let mouseOverTarget = false;
    const allContainersIntersect = (mouseEvent2, containers) => {
      for (const container of containers) {
        const { width, height, left, right, top, bottom } = container.getBoundingClientRect();
        if (width === 0 || height === 0) {
          return false;
        }
        const horizontalFit = mouseEvent2.clientX >= left && mouseEvent2.clientX < right;
        const verticalFit = mouseEvent2.clientY >= top && mouseEvent2.clientY < bottom;
        if (!horizontalFit || !verticalFit) {
          return false;
        }
      }
      return true;
    };
    for (const currentContainers of allContainersFromDropTarget) {
      if (allContainersIntersect(mouseEvent, currentContainers)) {
        mouseOverTarget = true;
        break;
      }
    }
    const { eElement, type } = this.dragSource;
    if (dropTarget.targetContainsSource && !dropTarget.getContainer().contains(eElement)) {
      return false;
    }
    return mouseOverTarget && dropTarget.isInterestedIn(type, eElement);
  }
  findCurrentDropTarget(mouseEvent) {
    const validDropTargets = [];
    const dropTargets = this.dropTargets;
    for (let i = 0, len2 = dropTargets.length; i < len2; ++i) {
      const target = dropTargets[i];
      if (this.isMouseOnDropTarget(mouseEvent, target)) {
        validDropTargets.push(target);
      }
    }
    const len = validDropTargets.length;
    if (len === 0) {
      return null;
    }
    if (len === 1) {
      return validDropTargets[0];
    }
    const rootNode = _getRootNode(this.beans);
    const elementStack = rootNode.elementsFromPoint(mouseEvent.clientX, mouseEvent.clientY);
    for (let i = 0, stackLen = elementStack.length; i < stackLen; ++i) {
      const el = elementStack[i];
      for (let targetIndex = 0, targetsLen = validDropTargets.length; targetIndex < targetsLen; targetIndex++) {
        const dropTarget = validDropTargets[targetIndex];
        const containerGroups = this.getAllContainersFromDropTarget(dropTarget);
        let matched = false;
        for (let groupIdx = 0, groupLen = containerGroups.length; groupIdx < groupLen && !matched; groupIdx++) {
          const group = containerGroups[groupIdx];
          for (let elIdx = 0, elLen = group.length; elIdx < elLen; elIdx++) {
            if (group[elIdx] === el) {
              matched = true;
              break;
            }
          }
        }
        if (matched) {
          return dropTarget;
        }
      }
    }
    return null;
  }
  addDropTarget(dropTarget) {
    this.dropTargets.push(dropTarget);
    if (dropTarget.external) {
      this.externalDropZoneCount++;
    }
  }
  removeDropTarget(dropTarget) {
    const container = dropTarget.getContainer();
    const dropTargets = this.dropTargets;
    let writeIndex = 0;
    for (let readIndex = 0, len = dropTargets.length; readIndex < len; ++readIndex) {
      const target = dropTargets[readIndex];
      if (target.getContainer() === container) {
        if (target.external) {
          --this.externalDropZoneCount;
        }
        continue;
      }
      if (writeIndex !== readIndex) {
        dropTargets[writeIndex] = target;
      }
      ++writeIndex;
    }
    dropTargets.length = writeIndex;
  }
  hasExternalDropZones() {
    return this.externalDropZoneCount > 0;
  }
  findExternalZone(container) {
    const dropTargets = this.dropTargets;
    for (let i = 0, len = dropTargets.length; i < len; ++i) {
      const zone = dropTargets[i];
      if (zone.external && zone.getContainer() === container) {
        return zone;
      }
    }
    return null;
  }
  dropTargetEvent(dropTarget, mouseEvent, fromNudge) {
    const {
      dragSource,
      dragItem,
      lastDraggingEvent,
      lastMouseEvent,
      dragInitialSourcePointerOffsetX,
      dragInitialSourcePointerOffsetY
    } = this;
    const dropZoneTarget = dropTarget.getContainer();
    const rect = dropZoneTarget.getBoundingClientRect();
    const { clientX, clientY } = mouseEvent;
    const xDir = clientX - (lastMouseEvent?.clientX || 0);
    const yDir = clientY - (lastMouseEvent?.clientY || 0);
    const draggingEvent = this.createEvent({
      event: mouseEvent,
      x: clientX - rect.left,
      // relative x
      y: clientY - rect.top,
      // relative y
      vDirection: yDir > 0 ? "down" : yDir < 0 ? "up" : null,
      hDirection: xDir < 0 ? "left" : xDir > 0 ? "right" : null,
      initialSourcePointerOffsetX: dragInitialSourcePointerOffsetX,
      initialSourcePointerOffsetY: dragInitialSourcePointerOffsetY,
      dragSource,
      fromNudge,
      dragItem,
      dropZoneTarget,
      dropTarget: lastDraggingEvent?.dropTarget ?? null,
      // updated by rowDragFeature
      changed: !!lastDraggingEvent?.changed
    });
    this.lastDraggingEvent = draggingEvent;
    return draggingEvent;
  }
  positionDragImageComp(event) {
    const gui = this.dragImageComp?.getGui();
    if (gui) {
      _anchorElementToMouseMoveEvent(gui, event, this.beans);
    }
  }
  removeDragImageComp(comp) {
    if (this.dragImageComp === comp) {
      this.dragImageComp = null;
    }
    if (comp) {
      this.disconnect?.();
      this.disconnect = null;
      this.destroyBean(comp);
    }
  }
  createAndUpdateDragImageComp(dragSource) {
    const promise = this.createDragImageComp(dragSource) ?? null;
    this.dragImageCompPromise = promise;
    promise?.then((dragImageComp) => {
      const lastMouseEvent = this.lastMouseEvent;
      if (promise !== this.dragImageCompPromise || !lastMouseEvent || !this.isAlive()) {
        this.destroyBean(dragImageComp);
        return;
      }
      this.dragImageCompPromise = null;
      this.dragImageLastIcon = void 0;
      this.dragImageLastLabel = void 0;
      const oldDragImageComp = this.dragImageComp;
      if (oldDragImageComp !== dragImageComp) {
        this.dragImageComp = dragImageComp;
        this.removeDragImageComp(oldDragImageComp);
      }
      if (dragImageComp) {
        this.appendDragImageComp(dragImageComp);
        this.updateDragImageComp();
        this.positionDragImageComp(lastMouseEvent);
      }
    });
  }
  appendDragImageComp(component) {
    const eGui = component.getGui();
    const style = eGui.style;
    style.position = "absolute";
    style.zIndex = "9999";
    if (this.beans.dragSvc?.hasPointerCapture()) {
      style.pointerEvents = "none";
    }
    this.beans.environment.setInstanceDomData(eGui);
    style.top = "20px";
    style.left = "20px";
    const targetEl = _getPageBody(this.beans);
    if (!targetEl) {
      this.warnNoBody();
      return;
    }
    this.disconnect = _initStyledRoot(this.beans.environment, targetEl, eGui, true);
  }
  updateDragImageComp() {
    const { dragImageComp, dragSource, lastDropTarget, lastDraggingEvent, dragImageLastLabel } = this;
    if (!dragImageComp) {
      return;
    }
    this.setDragImageCompIcon(lastDropTarget?.getIconName?.(lastDraggingEvent) ?? null);
    let label = dragSource?.dragItemName;
    if (typeof label === "function") {
      label = label(lastDraggingEvent);
    }
    label || (label = "");
    if (dragImageLastLabel !== label) {
      this.dragImageLastLabel = label;
      dragImageComp.setLabel(label);
    }
  }
};

// packages/ag-stack/src/events/pointerCapture.ts
var tryPointerCapture = (eElement, pointerId) => {
  if (pointerId != null && eElement?.setPointerCapture) {
    try {
      eElement.setPointerCapture(pointerId);
      return eElement.hasPointerCapture(pointerId);
    } catch {
    }
  }
  return false;
};
var capturePointer = (eElement, mouseEvent) => {
  if (typeof PointerEvent === "undefined" || !(mouseEvent instanceof PointerEvent)) {
    return null;
  }
  const pointerId = mouseEvent.pointerId;
  if (!tryPointerCapture(eElement, pointerId)) {
    return null;
  }
  const capture = {
    eElement,
    pointerId,
    onLost(pointerEvent) {
      pointerLostHandler(capture, pointerEvent);
    }
  };
  eElement.addEventListener("lostpointercapture", capture.onLost);
  return capture;
};
var releasePointerCapture = (capture) => {
  if (!capture) {
    return;
  }
  removeLostHandler(capture);
  const { eElement, pointerId } = capture;
  if (!eElement) {
    return;
  }
  try {
    eElement.releasePointerCapture(pointerId);
  } catch {
  }
  capture.eElement = null;
};
var removeLostHandler = (capture) => {
  const { eElement, onLost } = capture;
  if (eElement && onLost) {
    eElement.removeEventListener("lostpointercapture", onLost);
    capture.onLost = null;
  }
};
var pointerLostHandler = (capture, pointerEvent) => {
  removeLostHandler(capture);
  const { eElement, pointerId } = capture;
  if (eElement && pointerEvent.pointerId === pointerId) {
    tryPointerCapture(eElement, pointerId);
  }
};

// packages/ag-stack/src/core/baseDragService.ts
var activePointerDrags;
var handledDragEvents;
var PASSIVE_TRUE = { passive: true };
var PASSIVE_FALSE = { passive: false };
var addHandledDragEvent = (event) => {
  if (!handledDragEvents) {
    handledDragEvents = /* @__PURE__ */ new WeakSet();
  } else if (handledDragEvents.has(event)) {
    return false;
  }
  handledDragEvents.add(event);
  return true;
};
var BaseDragService = class extends AgAbstractBean {
  constructor() {
    super(...arguments);
    this.beanName = "dragSvc";
    this.dragging = false;
    this.drag = null;
    this.dragSources = [];
  }
  get startTarget() {
    return this.drag?.startTarget ?? null;
  }
  /** True if there is at least one active pointer drag in any BaseDragService instance in the page */
  isPointer() {
    return !!activePointerDrags?.has(_getRootNode(this.beans));
  }
  hasPointerCapture() {
    const capture = this.drag?.pointerCapture;
    return !!(capture && this.beans.eRootDiv.hasPointerCapture?.(capture.pointerId));
  }
  destroy() {
    if (this.drag) {
      this.cancelDrag();
    }
    const dragSources = this.dragSources;
    for (const entry of dragSources) {
      destroyDragSourceEntry(entry);
    }
    dragSources.length = 0;
    super.destroy();
  }
  removeDragSource(params) {
    const dragSources = this.dragSources;
    for (let i = 0, len = dragSources.length; i < len; ++i) {
      const entry = dragSources[i];
      if (entry.params === params) {
        dragSources.splice(i, 1);
        destroyDragSourceEntry(entry);
        break;
      }
    }
  }
  addDragSource(params) {
    if (!this.isAlive()) {
      return;
    }
    const { eElement, includeTouch } = params;
    const handlers = [];
    let oldTouchAction;
    if (includeTouch) {
      const style = eElement.style;
      if (style) {
        oldTouchAction = style.touchAction;
        style.touchAction = "none";
      }
    }
    const dragSource = { handlers, params, oldTouchAction };
    this.dragSources.push(dragSource);
    const pointerDownListener = (event) => this.onPointerDown(params, event);
    const mouseListener = (event) => this.onMouseDown(params, event);
    addTempEventHandlers(
      handlers,
      [eElement, "pointerdown", pointerDownListener, PASSIVE_FALSE],
      [eElement, "mousedown", mouseListener]
    );
    const suppressTouch = this.gos.get("suppressTouch");
    if (includeTouch && !suppressTouch) {
      const touchListener = (touchEvent) => this.onTouchStart(params, touchEvent);
      addTempEventHandlers(handlers, [eElement, "touchstart", touchListener, PASSIVE_FALSE]);
    }
  }
  cancelDrag(eElement) {
    const drag = this.drag;
    eElement ?? (eElement = drag?.eElement);
    if (eElement) {
      this.eventSvc.dispatchEvent({ type: "dragCancelled", target: eElement });
    }
    drag?.params.onDragCancel?.();
    this.destroyDrag();
  }
  shouldPreventMouseEvent(mouseEvent) {
    const type = mouseEvent.type;
    const isMouseMove = type === "mousemove" || type === "pointermove";
    return isMouseMove && mouseEvent.cancelable && _isEventFromThisInstance(this.beans, mouseEvent) && !_isFocusableFormField(getEventTargetElement(mouseEvent));
  }
  initDrag(drag, trackingHandlers, ...handlers) {
    this.drag = drag;
    const beans = this.beans;
    const onScroll = (event) => this.onScroll(event);
    const keydownEvent = (ev) => this.onKeyDown(ev);
    const rootEl = _getRootNode(beans);
    const eDocument = _getDocument(beans);
    addTempEventHandlers(
      drag.handlers,
      [rootEl, "contextmenu", preventEventDefault],
      [rootEl, "keydown", keydownEvent],
      [eDocument, "scroll", onScroll, { capture: true }],
      [eDocument.defaultView || window, "scroll", onScroll],
      ...handlers
    );
    for (const handler of trackingHandlers) {
      const [type, listener, options] = handler;
      addTempEventHandlers(drag.handlers, [rootEl, type, listener, options]);
      if (rootEl !== eDocument) {
        addTempEventHandlers(drag.handlers, [eDocument, type, listener, options]);
      }
    }
    if (rootEl !== eDocument) {
      addTempEventHandlers(drag.handlers, [rootEl, "scroll", onScroll, { capture: true }]);
    }
  }
  destroyDrag() {
    this.dragging = false;
    const drag = this.drag;
    if (drag) {
      const rootEl = drag.rootEl;
      if (activePointerDrags?.get(rootEl) === drag) {
        activePointerDrags.delete(rootEl);
      }
      this.drag = null;
      releasePointerCapture(drag.pointerCapture);
      clearTempEventHandlers(drag.handlers);
    }
  }
  // Pointer Events path (preferred when supported)
  onPointerDown(params, pointerEvent) {
    if (this.isPointer()) {
      return;
    }
    const beans = this.beans;
    if (handledDragEvents?.has(pointerEvent)) {
      return;
    }
    const pointerType = pointerEvent.pointerType;
    if (pointerType !== "mouse" && pointerType !== "pen") {
      if (beans.gos.get("suppressTouch") || !params.includeTouch) {
        return;
      }
      if (params.stopPropagationForTouch) {
        pointerEvent.stopPropagation();
      }
      if (_isFocusableFormField(getEventTargetElement(pointerEvent))) {
        return;
      }
    }
    if (!pointerEvent.isPrimary) {
      return;
    }
    if (pointerType === "mouse" && pointerEvent.button !== 0) {
      return;
    }
    this.destroyDrag();
    const rootEl = _getRootNode(beans);
    const eElement = params.eElement;
    const pointerId = pointerEvent.pointerId;
    const pointerDrag = new Dragging(rootEl, params, pointerEvent, pointerId);
    activePointerDrags ?? (activePointerDrags = /* @__PURE__ */ new WeakMap());
    activePointerDrags.set(rootEl, pointerDrag);
    const onPointerMove = (ev) => {
      if (ev.pointerId === pointerId) {
        this.onMouseOrPointerMove(ev);
      }
    };
    const onUp = (ev) => {
      if (ev.pointerId === pointerId) {
        this.onMouseOrPointerUp(ev);
      }
    };
    const onCancel = (ev) => {
      if (ev.pointerId === pointerId && addHandledDragEvent(ev)) {
        this.cancelDrag();
      }
    };
    const dragPreventEventDefault = (e) => this.draggingPreventDefault(e);
    this.initDrag(
      pointerDrag,
      [
        ["pointerup", onUp],
        ["pointercancel", onCancel],
        ["pointermove", onPointerMove, PASSIVE_FALSE]
      ],
      [rootEl, "touchmove", dragPreventEventDefault, PASSIVE_FALSE],
      [eElement, "mousemove", dragPreventEventDefault, PASSIVE_FALSE]
    );
    if (params.dragStartPixels === 0) {
      this.onMouseOrPointerMove(pointerEvent);
    } else {
      addHandledDragEvent(pointerEvent);
    }
  }
  // gets called whenever mouse down on any drag source
  onTouchStart(params, touchEvent) {
    const suppressTouch = this.gos.get("suppressTouch");
    if (suppressTouch || !params.includeTouch) {
      return;
    }
    if (!addHandledDragEvent(touchEvent)) {
      return;
    }
    if (_isFocusableFormField(getEventTargetElement(touchEvent))) {
      return;
    }
    if (params.stopPropagationForTouch) {
      touchEvent.stopPropagation();
    }
    if (this.isPointer()) {
      if (this.dragging) {
        preventEventDefault(touchEvent);
      }
      return;
    }
    this.destroyDrag();
    const beans = this.beans;
    const rootEl = _getRootNode(beans);
    const touchDrag = new Dragging(rootEl, params, touchEvent.touches[0]);
    const touchMoveEvent = (e) => this.onTouchMove(e);
    const touchEndEvent = (e) => this.onTouchUp(e);
    const touchCancelEvent = (e) => this.onTouchCancel(e);
    const dragPreventEventDefault = (e) => this.draggingPreventDefault(e);
    const rootNode = _getRootNode(beans);
    const target = touchEvent.target ?? params.eElement;
    this.initDrag(
      touchDrag,
      [],
      [target, "touchmove", touchMoveEvent, PASSIVE_TRUE],
      [target, "touchend", touchEndEvent, PASSIVE_TRUE],
      [target, "touchcancel", touchCancelEvent, PASSIVE_TRUE],
      [rootNode, "touchmove", dragPreventEventDefault, PASSIVE_FALSE],
      [rootNode, "touchend", touchEndEvent, PASSIVE_FALSE],
      [rootNode, "touchcancel", touchCancelEvent, PASSIVE_FALSE]
    );
    if (params.dragStartPixels === 0) {
      this.onMove(touchDrag.start);
    }
  }
  /** preventEventDefault on the event while dragging only and if the event is cancellable */
  draggingPreventDefault(e) {
    if (this.dragging) {
      preventEventDefault(e);
    }
  }
  // gets called whenever mouse down on any drag source
  onMouseDown(params, mouseEvent) {
    if (mouseEvent.button !== 0) {
      return;
    }
    if (handledDragEvents?.has(mouseEvent)) {
      return;
    }
    if (this.isPointer()) {
      return;
    }
    const beans = this.beans;
    this.destroyDrag();
    const rootEl = _getRootNode(beans);
    const mouseDrag = new Dragging(rootEl, params, mouseEvent);
    const mouseMoveEvent = (event) => this.onMouseOrPointerMove(event);
    const mouseUpEvent = (event) => this.onMouseOrPointerUp(event);
    this.initDrag(mouseDrag, [
      ["mousemove", mouseMoveEvent],
      ["mouseup", mouseUpEvent]
    ]);
    if (params.dragStartPixels === 0) {
      this.onMouseOrPointerMove(mouseEvent);
    } else {
      addHandledDragEvent(mouseEvent);
    }
  }
  onScroll(event) {
    if (!addHandledDragEvent(event)) {
      return;
    }
    const drag = this.drag;
    const lastDrag = drag?.lastDrag;
    if (lastDrag && this.dragging) {
      drag.params?.onDragging?.(lastDrag);
    }
  }
  /** only gets called after a mouse down - as this is only added after mouseDown and is removed when mouseUp happens */
  onMouseOrPointerMove(mouseEvent) {
    if (!addHandledDragEvent(mouseEvent)) {
      return;
    }
    if (_isBrowserSafari()) {
      _getDocument(this.beans).getSelection()?.removeAllRanges();
    }
    if (this.shouldPreventMouseEvent(mouseEvent)) {
      preventEventDefault(mouseEvent);
    }
    this.onMove(mouseEvent);
  }
  onTouchCancel(touchEvent) {
    const drag = this.drag;
    if (!drag || !addHandledDragEvent(touchEvent)) {
      return;
    }
    if (!_getFirstActiveTouch(drag.start, touchEvent.changedTouches)) {
      return;
    }
    this.cancelDrag();
  }
  onTouchMove(touchEvent) {
    const drag = this.drag;
    if (!drag || !addHandledDragEvent(touchEvent)) {
      return;
    }
    const touch = _getFirstActiveTouch(drag.start, touchEvent.touches);
    if (touch) {
      this.onMove(touch);
      this.draggingPreventDefault(touchEvent);
    }
  }
  onMove(currentEvent) {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    drag.lastDrag = currentEvent;
    const dragSource = drag.params;
    if (!this.dragging) {
      const start = drag.start;
      const dragStartPixels = dragSource.dragStartPixels;
      const requiredPixelDiff = dragStartPixels ?? 4;
      if (_areEventsNear(currentEvent, start, requiredPixelDiff)) {
        return;
      }
      this.dragging = true;
      if (dragSource.capturePointer) {
        drag.pointerCapture = capturePointer(this.beans.eRootDiv, currentEvent);
      }
      this.eventSvc.dispatchEvent({
        type: "dragStarted",
        target: dragSource.eElement
      });
      dragSource.onDragStart?.(start);
      if (this.drag !== drag) {
        return;
      }
      dragSource.onDragging?.(start);
      if (this.drag !== drag) {
        return;
      }
    }
    dragSource.onDragging?.(currentEvent);
  }
  onTouchUp(touchEvent) {
    const drag = this.drag;
    if (drag && addHandledDragEvent(touchEvent)) {
      this.onUp(_getFirstActiveTouch(drag.start, touchEvent.changedTouches));
    }
  }
  onMouseOrPointerUp(mouseEvent) {
    if (addHandledDragEvent(mouseEvent)) {
      this.onUp(mouseEvent);
    }
  }
  onUp(eventOrTouch) {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    if (!eventOrTouch) {
      eventOrTouch = drag.lastDrag;
    }
    if (eventOrTouch && this.dragging) {
      this.dragging = false;
      drag.params.onDragStop?.(eventOrTouch);
      this.eventSvc.dispatchEvent({
        type: "dragStopped",
        target: drag.params.eElement
      });
    }
    this.destroyDrag();
  }
  // shared keydown handler to cancel current drag with ESC
  onKeyDown(event) {
    if (event.key === KeyCode.ESCAPE) {
      this.cancelDrag();
    }
  }
};
var destroyDragSourceEntry = (dragSource) => {
  clearTempEventHandlers(dragSource.handlers);
  const oldTouchAction = dragSource.oldTouchAction;
  if (oldTouchAction != null) {
    const style = dragSource.params.eElement.style;
    if (style) {
      style.touchAction = oldTouchAction;
    }
  }
};
var Dragging = class {
  constructor(rootEl, params, start, pointerId = null) {
    this.rootEl = rootEl;
    this.params = params;
    this.start = start;
    this.pointerId = pointerId;
    this.handlers = [];
    this.lastDrag = null;
    this.pointerCapture = null;
    this.eElement = params.eElement;
    this.startTarget = start.target;
  }
};
var getEventTargetElement = (event) => {
  const target = event.target;
  return target instanceof Element ? target : null;
};

// packages/ag-stack/src/theming/legacyTheme.ts
var LegacyTheme = class {
  constructor(eRootDiv, onClassesChanged) {
    this.eRootDiv = eRootDiv;
    this._type = "legacy";
    this.mutationObserver = new MutationObserver(onClassesChanged);
  }
  _getCssClasses() {
    const themeClasses = /* @__PURE__ */ new Set();
    this.mutationObserver.disconnect();
    let node = this.eRootDiv.parentElement;
    while (node) {
      if (!node.classList.contains("ag-styled-root")) {
        let isThemeEl = false;
        for (const cls of node.classList) {
          if (cls.startsWith("ag-theme-")) {
            isThemeEl = true;
            themeClasses.add(cls);
          }
        }
        if (isThemeEl) {
          this.mutationObserver.observe(node, {
            attributes: true,
            attributeFilter: ["class"]
          });
        }
      }
      node = node.parentElement;
    }
    return ["", [...themeClasses].join(" ")];
  }
  _stopUse() {
    this.mutationObserver.disconnect();
  }
};

// packages/ag-stack/src/theming/shared/shared-css.ts
var defaultLightColorSchemeParams = {
  backgroundColor: "#fff",
  foregroundColor: "#181d1f",
  borderColor: foregroundMix(0.15),
  chromeBackgroundColor: foregroundBackgroundMix(0.02),
  browserColorScheme: "light"
};
var defaultFontFamily = () => [
  "-apple-system",
  "BlinkMacSystemFont",
  "Segoe UI",
  "Roboto",
  "Oxygen-Sans",
  "Ubuntu",
  "Cantarell",
  "Helvetica Neue",
  "sans-serif"
];
var defaultMonospaceFontFamily = () => [
  "ui-monospace",
  "SFMono-Regular",
  "Menlo",
  "Consolas",
  "Liberation Mono",
  "monospace"
];
var sharedDefaults = {
  ...defaultLightColorSchemeParams,
  textColor: foregroundColor,
  accentColor: "#2196f3",
  rowHoverColor: accentMix(0.08),
  invalidColor: "#e02525",
  fontFamily: defaultFontFamily(),
  subtleTextColor: {
    ref: "textColor",
    mix: 0.5
  },
  borderWidth: 1,
  borderRadius: 4,
  spacing: 8,
  fontSize: 14,
  fontWeight: 400,
  focusShadow: {
    spread: 3,
    color: accentMix(0.5)
  },
  focusErrorShadow: {
    spread: 3,
    color: {
      ref: "invalidColor",
      onto: "backgroundColor",
      mix: 0.5
    }
  },
  popupShadow: "0 0 16px #00000026",
  cardShadow: "0 1px 4px 1px #00000018",
  dropdownShadow: { ref: "cardShadow" },
  listItemHeight: {
    calc: "max(iconSize, dataFontSize) + widgetVerticalSpacing"
  },
  listItemFocusShadow: { ref: "focusShadow" },
  dragAndDropImageBackgroundColor: backgroundColor,
  dragAndDropImageBorder: true,
  dragAndDropImageNotAllowedBorder: {
    color: {
      ref: "invalidColor",
      onto: "dragAndDropImageBackgroundColor",
      mix: 0.5
    }
  },
  dragAndDropImageShadow: {
    ref: "popupShadow"
  },
  iconSize: 16,
  iconColor: "inherit",
  scrollbarThumbColor: "unset",
  scrollbarTrackColor: "unset",
  scrollbarWidth: "unset",
  toggleButtonWidth: 28,
  toggleButtonHeight: 18,
  toggleButtonOnBackgroundColor: accentColor,
  toggleButtonOffBackgroundColor: foregroundBackgroundMix(0.3),
  toggleButtonSwitchBackgroundColor: backgroundColor,
  toggleButtonSwitchInset: 2,
  tooltipArrowSize: 5,
  tooltipBackgroundColor: {
    ref: "chromeBackgroundColor"
  },
  tooltipErrorBackgroundColor: {
    ref: "invalidColor",
    onto: "backgroundColor",
    mix: 0.1
  },
  tooltipTextColor: {
    ref: "textColor"
  },
  tooltipErrorTextColor: {
    ref: "invalidColor"
  },
  tooltipBorder: true,
  tooltipErrorBorder: {
    color: {
      ref: "invalidColor",
      onto: "backgroundColor",
      mix: 0.25
    }
  },
  panelBackgroundColor: backgroundColor,
  panelTitleBarHeight: { ref: "headerHeight" },
  panelTitleBarBackgroundColor: {
    ref: "headerBackgroundColor"
  },
  panelTitleBarIconColor: {
    ref: "headerTextColor"
  },
  panelTitleBarTextColor: {
    ref: "headerTextColor"
  },
  panelTitleBarFontFamily: {
    ref: "headerFontFamily"
  },
  panelTitleBarFontSize: {
    ref: "headerFontSize"
  },
  panelTitleBarFontWeight: {
    ref: "headerFontWeight"
  },
  panelTitleBarBorder: true,
  panelTitleBarHorizontalPadding: { calc: "spacing * 2" },
  listItemSelectedIconColor: "inherit",
  selectedRowBackgroundColor: accentMix(0.12),
  selectCellBackgroundColor: foregroundMix(0.07),
  selectCellBorder: {
    color: foregroundMix(0.13)
  },
  listDragIndicatorWidth: 1,
  wrapperBackgroundColor: backgroundColor,
  // Unlike other picker field params, pickerFieldHeight must be a shared param
  // because the pagination panel height depends on it
  pickerFieldHeight: {
    calc: "max(iconSize, fontSize) + spacing * 2"
  },
  dialogShadow: {
    ref: "popupShadow"
  },
  dialogBorder: {
    color: foregroundMix(0.2)
  },
  widgetContainerHorizontalPadding: {
    calc: "spacing * 1.5"
  },
  widgetContainerVerticalPadding: {
    calc: "spacing * 1.5"
  },
  widgetHorizontalSpacing: {
    calc: "spacing * 1.5"
  },
  widgetVerticalSpacing: {
    ref: "spacing"
  },
  dataFontSize: {
    ref: "fontSize"
  },
  headerBackgroundColor: {
    ref: "chromeBackgroundColor"
  },
  headerFontFamily: {
    ref: "fontFamily"
  },
  headerFontSize: {
    ref: "fontSize"
  },
  headerFontWeight: 500,
  headerTextColor: {
    ref: "textColor"
  },
  headerHeight: {
    calc: "max(iconSize, headerFontSize) + spacing * 4 * headerVerticalPaddingScale"
  },
  headerVerticalPaddingScale: 1,
  menuBorder: {
    color: foregroundMix(0.2)
  },
  menuBackgroundColor: foregroundBackgroundMix(0.03),
  menuTextColor: foregroundBackgroundMix(0.95),
  menuShadow: {
    ref: "popupShadow"
  },
  menuSeparatorColor: {
    ref: "borderColor"
  }
};

// packages/ag-stack/src/theming/themeTypeUtils.ts
var paramTypes = [
  "colorScheme",
  "color",
  "length",
  "scale",
  "borderStyle",
  "border",
  "shadow",
  "image",
  "fontFamily",
  "fontWeight",
  "fontStyle",
  "duration",
  "scrollbarWidth",
  "backdropFilter",
  "textDecoration"
];
var getParamType = memoize((param) => {
  param = param.toLowerCase();
  return paramTypes.find((type) => param.endsWith(type.toLowerCase())) ?? "length";
});
var literalToCSS = (value) => {
  if (typeof value === "object" && value?.ref) {
    return paramToVariableExpression(value.ref);
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return false;
};
var colorValueToCss = (value) => {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "object" && value && "ref" in value) {
    const colorExpr = paramToVariableExpression(value.ref);
    if (value.mix == null) {
      return colorExpr;
    }
    const backgroundExpr = value.onto ? paramToVariableExpression(value.onto) : "transparent";
    return `color-mix(in srgb, ${backgroundExpr}, ${colorExpr} ${clamp(value.mix * 100, 0, 100)}%)`;
  }
  return false;
};
var colorSchemeValueToCss = literalToCSS;
var lengthValueToCss = (value) => {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return `${value}px`;
  }
  if (typeof value === "object" && value && "calc" in value) {
    const valueWithSpaces = value.calc.replace(/ ?[*/+] ?/g, " $& ");
    return `calc(${valueWithSpaces.replace(/-?\b[a-z][a-z0-9]*\b(?![-(])/gi, (p) => p[0] === "-" ? p : " " + paramToVariableExpression(p) + " ")})`;
  }
  if (typeof value === "object" && value && "ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  return false;
};
var scaleValueToCss = literalToCSS;
var borderValueToCss = (value, param) => {
  if (typeof value === "string") {
    return value;
  }
  if (value === true) {
    return borderValueToCss({}, param);
  }
  if (value === false) {
    return "none";
  }
  if (typeof value === "object" && value && "ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  return borderStyleValueToCss(value.style ?? "solid") + " " + lengthValueToCss(value.width ?? { ref: "borderWidth" }) + " " + colorValueToCss(value.color ?? { ref: "borderColor" });
};
var shadowValueParamsToCss = (value) => {
  return [
    lengthValueToCss(value.offsetX ?? 0),
    lengthValueToCss(value.offsetY ?? 0),
    lengthValueToCss(value.radius ?? 0),
    lengthValueToCss(value.spread ?? 0),
    colorValueToCss(value.color ?? { ref: "foregroundColor" }),
    ...value.inset ? ["inset"] : []
  ].join(" ");
};
var shadowValueToCss = (value) => {
  if (typeof value === "string") {
    return value;
  }
  if (value === false) {
    return "none";
  }
  if (typeof value === "object" && value && "ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  if (Array.isArray(value)) {
    return value.map(shadowValueParamsToCss).join(", ");
  }
  return shadowValueParamsToCss(value);
};
var borderStyleValueToCss = literalToCSS;
var textDecorationValueToCss = (value) => {
  if (typeof value === "string") {
    return value;
  }
  if (value === true) {
    return textDecorationValueToCss({});
  }
  if (value === false) {
    return "none";
  }
  if (typeof value !== "object" || !value) {
    return false;
  }
  if ("ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  const thickness = value.thickness == null ? "" : lengthValueToCss(value.thickness);
  const color = value.color == null ? "" : colorValueToCss(value.color);
  if (thickness === false || color === false) {
    return false;
  }
  return [value.line ?? "underline", value.style ?? "solid", thickness, color].filter(Boolean).join(" ");
};
var scrollbarWidthValueToCss = literalToCSS;
var fontFamilyValueToCss = (value) => {
  if (typeof value === "string") {
    return value.includes(",") ? value : quoteUnsafeChars(value);
  }
  if (typeof value === "object" && value && "googleFont" in value) {
    return fontFamilyValueToCss(value.googleFont);
  }
  if (typeof value === "object" && value && "ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  if (Array.isArray(value)) {
    return value.map((font) => {
      if (typeof font === "object" && "googleFont" in font) {
        font = font.googleFont;
      }
      return quoteUnsafeChars(font);
    }).join(", ");
  }
  return false;
};
var quoteUnsafeChars = (font) => (
  // don't quote var() expressions or quote safe identifier names, so that
  // people can specify fonts like sans-serif which are keywords not strings,
  // or var(--my-var)
  /^[\w-]+$|\w\(/.test(font) ? font : JSON.stringify(font)
);
var fontWeightValueToCss = literalToCSS;
var fontStyleValueToCss = literalToCSS;
var imageValueToCss = (value) => {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "object" && value && "url" in value) {
    return `url(${JSON.stringify(value.url)})`;
  }
  if (typeof value === "object" && value && "svg" in value) {
    return imageValueToCss({ url: `data:image/svg+xml,${encodeURIComponent(value.svg)}` });
  }
  if (typeof value === "object" && value && "ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  return false;
};
var durationValueToCss = (value, param, themeLogger) => {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    if (value >= 10) {
      themeLogger?.warn(104, { value, param });
    }
    return `${value}s`;
  }
  if (typeof value === "object" && value && "ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  return false;
};
var backdropFilterFunctionNames = /* @__PURE__ */ new Set([
  "blur",
  "brightness",
  "contrast",
  "grayscale",
  "invert",
  "opacity",
  "saturate",
  "sepia"
]);
var backdropFilterFunctionToCss = (filter) => {
  const names = typeof filter === "object" && filter ? Object.keys(filter) : void 0;
  if (names?.length !== 1 || !backdropFilterFunctionNames.has(names[0])) {
    return false;
  }
  const name = names[0];
  const argument = filter[name];
  const argumentCss = name !== "blur" && typeof argument === "number" ? String(argument) : lengthValueToCss(argument);
  return argumentCss === false ? false : `${name}(${argumentCss})`;
};
var backdropFilterValueToCss = (value) => {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "none";
    }
    const functions = value.map(backdropFilterFunctionToCss);
    return functions.includes(false) ? false : functions.join(" ");
  }
  if (typeof value === "object" && value && "ref" in value) {
    return paramToVariableExpression(value.ref);
  }
  return false;
};
var paramValidators = {
  color: colorValueToCss,
  colorScheme: colorSchemeValueToCss,
  length: lengthValueToCss,
  scale: scaleValueToCss,
  border: borderValueToCss,
  borderStyle: borderStyleValueToCss,
  shadow: shadowValueToCss,
  image: imageValueToCss,
  fontFamily: fontFamilyValueToCss,
  fontWeight: fontWeightValueToCss,
  fontStyle: fontStyleValueToCss,
  duration: durationValueToCss,
  scrollbarWidth: scrollbarWidthValueToCss,
  backdropFilter: backdropFilterValueToCss,
  textDecoration: textDecorationValueToCss
};
var paramValueToCss = (param, value, themeLogger, additionalTypes) => {
  if (additionalTypes) {
    const lowerParam = param.toLowerCase();
    for (const suffix of Object.keys(additionalTypes)) {
      if (lowerParam.endsWith(suffix.toLowerCase())) {
        return additionalTypes[suffix](value, param, themeLogger);
      }
    }
  }
  const type = getParamType(param);
  return paramValidators[type](value, param, themeLogger);
};

// packages/ag-stack/src/theming/themeImpl.ts
var RESERVED_MODE_NAMES = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var _asThemeImpl = (theme) => {
  if (!(theme instanceof ThemeImpl)) {
    throw new Error("theme is not an object created by createTheme");
  }
  return theme;
};
var createSharedTheme = (options) => new ThemeImpl(options);
var ThemeImpl = class _ThemeImpl {
  constructor(params, parts = []) {
    this.params = params;
    this.parts = parts;
    this._type = "theming-api";
  }
  withPart(part) {
    if (typeof part === "function") {
      part = part();
    }
    if (!(part instanceof PartImpl)) {
      this.params.themeLogger.preInitErr(259, "Invalid part", { part });
      return this;
    }
    return new _ThemeImpl(this.params, [...this.parts, part]);
  }
  withoutPart(feature) {
    return this.withPart(createPart({ feature }));
  }
  withParams(params, mode = defaultModeName) {
    return this.withPart(
      createPart({
        modeParams: { [mode]: params }
      })
    );
  }
  _startUse({ environment, styleContainer, cssLayer, nonce, loadThemeGoogleFonts }) {
    if (_isStyleInjectionDisabled()) {
      return;
    }
    const googleFontsUsed = getGoogleFontsUsed(this);
    if (googleFontsUsed.length > 0) {
      for (const googleFont of googleFontsUsed) {
        if (loadThemeGoogleFonts) {
          loadGoogleFont(googleFont, nonce);
        }
      }
    }
    for (const part of this.parts) {
      part.use(styleContainer, cssLayer, nonce);
    }
    _useParamsCss(environment, this._getParamsCss(), this._getParamsClassName(), styleContainer, cssLayer, nonce);
  }
  _getCssClasses() {
    if (FORCE_LEGACY_THEMES) {
      return ["", "ag-theme-quartz"];
    }
    return this._cssClassCache ?? (this._cssClassCache = [
      this._getParamsClassName(true),
      deduplicatePartsByFeature(this.parts).map((part) => part.use(void 0, void 0, void 0)).filter(Boolean).concat(this._getParamsClassName()).join(" ")
    ]);
  }
  _getClassNamesId() {
    return this._classNamesId ?? (this._classNamesId = ++getInjectionState().paramsId);
  }
  _getParamsClassName(inherit = false) {
    return `ag-theme-${inherit ? "inherit" : "params"}-${this._getClassNamesId()}`;
  }
  _getModeParams() {
    let paramsCache = this._paramsCache;
    if (!paramsCache) {
      const mergedModeParams = {
        // NOTE: defining the default mode here is important, it ensures
        // that the default mode is first in iteration order, which puts
        // it first in outputted CSS, allowing other modes to override it
        [defaultModeName]: { ...sharedDefaults }
      };
      for (const part of deduplicatePartsByFeature(this.parts)) {
        for (const partMode of Object.keys(part.modeParams)) {
          const partParams = part.modeParams[partMode];
          if (RESERVED_MODE_NAMES.has(partMode)) {
            this.params.themeLogger.warn(362, { mode: partMode });
          } else if (partParams) {
            const mergedParams = mergedModeParams[partMode] ?? (mergedModeParams[partMode] = {});
            const partParamNames = /* @__PURE__ */ new Set();
            for (const partParamName of Object.keys(partParams)) {
              const partParamValue = partParams[partParamName];
              if (partParamValue !== void 0) {
                mergedParams[partParamName] = partParamValue;
                partParamNames.add(partParamName);
              }
            }
            if (partMode === defaultModeName) {
              for (const mergedMode of Object.keys(mergedModeParams)) {
                const mergedParams2 = mergedModeParams[mergedMode];
                if (mergedMode !== defaultModeName) {
                  for (const partParamName of partParamNames) {
                    delete mergedParams2[partParamName];
                  }
                }
              }
            }
          }
        }
      }
      this._paramsCache = paramsCache = mergedModeParams;
    }
    return paramsCache;
  }
  _getParamsCss() {
    if (!this._paramsCssCache) {
      let variablesCss = "";
      let inheritanceCss = "";
      const modeParams = this._getModeParams();
      const { overridePrefix, themeLogger, paramTypes: paramTypes2 } = this.params;
      const cssOverridePrefix = overridePrefix ? `--ag-${overridePrefix}-` : void 0;
      for (const mode of Object.keys(modeParams)) {
        const params = modeParams[mode];
        if (mode !== defaultModeName) {
          const escapedMode = typeof CSS === "object" ? CSS.escape(mode) : mode;
          const wrapPrefix = `:where(html[data-ag-theme-mode="${escapedMode}"],body[data-ag-theme-mode="${escapedMode}"],.ag-theme-mode[data-ag-theme-mode="${escapedMode}"]) & {
`;
          variablesCss += wrapPrefix;
          inheritanceCss += wrapPrefix;
        }
        for (const key of Object.keys(params).sort()) {
          const value = params[key];
          const cssValue = paramValueToCss(key, value, themeLogger, paramTypes2);
          if (cssValue === false) {
            themeLogger.error(107, { key, value });
          } else {
            const cssName = paramToVariableName(key);
            const overrideName = cssOverridePrefix ? cssName.replace("--ag-", cssOverridePrefix) : cssName;
            const inheritedName = cssName.replace("--ag-", "--ag-inherited-");
            variablesCss += `	${cssName}: var(${inheritedName}, ${cssValue});
`;
            inheritanceCss += `	${inheritedName}: var(${overrideName});
`;
          }
        }
        if (mode !== defaultModeName) {
          variablesCss += "}\n";
          inheritanceCss += "}\n";
        }
      }
      let css = `:where(.${this._getParamsClassName()}) {
${variablesCss}}
`;
      css += `:where(.${this._getParamsClassName(true)}) {
${inheritanceCss}}
`;
      this._paramsCssCache = css;
    }
    return this._paramsCssCache;
  }
};
var deduplicatePartsByFeature = (parts) => {
  const lastPartByFeature = /* @__PURE__ */ new Map();
  for (const part of parts) {
    lastPartByFeature.set(part.feature, part);
  }
  const result = [];
  for (const part of parts) {
    if (!part.feature || lastPartByFeature.get(part.feature) === part) {
      result.push(part);
    }
  }
  return result;
};
var getGoogleFontsUsed = (theme) => {
  const googleFontsUsed = /* @__PURE__ */ new Set();
  const visitParamValue = (paramValue) => {
    if (Array.isArray(paramValue)) {
      paramValue.forEach(visitParamValue);
    } else {
      const googleFont = paramValue?.googleFont;
      if (typeof googleFont === "string") {
        googleFontsUsed.add(googleFont);
      }
    }
  };
  const allModeValues = Object.values(theme._getModeParams());
  const allValues = allModeValues.flatMap((mv) => Object.values(mv));
  allValues.forEach(visitParamValue);
  return Array.from(googleFontsUsed).sort();
};
var uninstalledLegacyCSS = false;
var uninstallLegacyCSS = () => {
  if (uninstalledLegacyCSS) {
    return;
  }
  uninstalledLegacyCSS = true;
  for (const style of Array.from(document.head.querySelectorAll('style[data-ag-scope="legacy"]'))) {
    style.remove();
  }
};
var loadGoogleFont = async (font, nonce) => {
  const css = `@import url('https://${googleFontsDomain}/css2?family=${encodeURIComponent(font)}:wght@100;200;300;400;500;600;700;800;900&display=swap');
`;
  _injectGlobalCSS(css, document.head, `googleFont:${font}`, void 0, 0, nonce);
};
var googleFontsDomain = "fonts.googleapis.com";

// packages/ag-stack/src/core/baseEnvironment.ts
var LIST_ITEM_HEIGHT = {
  changeKey: "listItemHeight",
  type: "length",
  defaultValue: 24
};
var INSTANCE_DOM_KEY = "__ag_grid_instance";
var instanceSequence = 0;
var BaseEnvironment = class extends AgAbstractBean {
  constructor() {
    super(...arguments);
    this.beanName = "environment";
    this.instanceId = instanceSequence++;
    this.sizeEls = /* @__PURE__ */ new Map();
    this.lastKnownValues = /* @__PURE__ */ new Map();
    this.sizesMeasured = false;
    this.globalCSS = /* @__PURE__ */ new Map();
  }
  wireBeans(beans) {
    this.eRootDiv = beans.eRootDiv;
  }
  addDetachedRoot(element) {
    return this.beans.tooltipSvc?.listenOutsideRoot(element);
  }
  setInstanceDomData(element) {
    element[INSTANCE_DOM_KEY] = this.instanceId;
  }
  /** True when the nearest tagged ancestor of `element` belongs to this instance. */
  isElementInThisInstance(element) {
    let pointer = element;
    while (pointer) {
      const instanceId = pointer[INSTANCE_DOM_KEY];
      if (instanceId != null) {
        return instanceId === this.instanceId;
      }
      pointer = _getParentElementOrShadowHost(pointer);
    }
    return false;
  }
  postConstruct() {
    const { gos, eRootDiv } = this;
    this.setInstanceDomData(eRootDiv);
    const themeStyleContainer = gos.get("themeStyleContainer");
    const hasShadowRootGlobal = typeof ShadowRoot !== "undefined";
    const isShadowRoot = hasShadowRootGlobal && eRootDiv.getRootNode() instanceof ShadowRoot;
    this.eStyleContainer = (typeof themeStyleContainer === "function" ? themeStyleContainer() : themeStyleContainer) ?? (isShadowRoot ? eRootDiv : document.head);
    if (!themeStyleContainer && !isShadowRoot && hasShadowRootGlobal) {
      warnOnAttachToShadowRoot(eRootDiv, this.shadowRootError.bind(this), this.addDestroyFunc.bind(this));
    }
    this.cssLayer = gos.get("themeCssLayer");
    this.styleNonce = gos.get("styleNonce");
    this.addManagedPropertyListener("theme", () => this.handleThemeChange());
    this.handleThemeChange();
    this.initStyledRoot();
    this.getSizeEl(LIST_ITEM_HEIGHT);
    this.initVariables();
    this.addDestroyFunc(() => {
      this.theme._stopUse?.();
      _unregisterInstanceUsingThemingAPI(this);
    });
  }
  getStyledRootClasses(hasAncestorStyledRoot, legacyThemeClassesInherited) {
    const [inheritClass, applyClass] = this.theme._getCssClasses();
    const directionClass = this.gos.get("enableRtl") ? "ag-rtl" : "ag-ltr";
    if (hasAncestorStyledRoot) {
      return ["", "", directionClass];
    }
    if (legacyThemeClassesInherited && this.theme._type === "legacy") {
      return [inheritClass, "", directionClass];
    }
    return [inheritClass, applyClass, directionClass];
  }
  onThemeChanged(handler) {
    const listener = (e) => {
      if (e.themeChanged) {
        handler();
      }
    };
    this.eventSvc.addListener("stylesChanged", listener);
    return () => this.eventSvc.removeListener("stylesChanged", listener);
  }
  addGlobalCSS(css, debugId) {
    this.globalCSS.set(css, debugId);
    if (this.getThemeType() === "theming-api") {
      _injectGlobalCSS(css, this.eStyleContainer, debugId, this.cssLayer, 0, this.styleNonce);
    }
  }
  getDefaultListItemHeight() {
    return this.getCSSVariablePixelValue(LIST_ITEM_HEIGHT);
  }
  getCSSVariablePixelValue(variable) {
    const cached = this.lastKnownValues.get(variable);
    if (cached != null) {
      return cached;
    }
    const measurement = this.measureSizeEl(variable);
    if (typeof measurement !== "number") {
      return variable.defaultValue;
    }
    this.lastKnownValues.set(variable, measurement);
    return measurement;
  }
  measureSizeEl(variable) {
    const sizeEl = this.getSizeEl(variable);
    if (sizeEl.offsetParent == null) {
      return "detached";
    }
    const newSize = sizeEl.offsetWidth - 1;
    if (newSize === NO_VALUE_SENTINEL) {
      return "no-styles";
    }
    this.sizesMeasured = true;
    if (newSize < 0) {
      return "no-length";
    }
    return newSize;
  }
  getMeasurementContainer() {
    let container = this.eMeasurementContainer;
    if (!container) {
      container = this.eMeasurementContainer = _createAgElement({ tag: "div", cls: "ag-measurement-container" });
      this.eRootDiv.appendChild(container);
      this.addDestroyFunc(() => container?.remove());
    }
    return container;
  }
  getSizeEl(variable) {
    let sizeEl = this.sizeEls.get(variable);
    if (sizeEl) {
      return sizeEl;
    }
    const container = this.getMeasurementContainer();
    sizeEl = _createAgElement({ tag: "div" });
    const cssName = this.setSizeElStyles(sizeEl, variable);
    container.appendChild(sizeEl);
    this.sizeEls.set(variable, sizeEl);
    const { type, noWarn } = variable;
    if (type !== "length" && type !== "border") {
      return sizeEl;
    }
    let lastMeasurement = this.measureSizeEl(variable);
    if (lastMeasurement === "no-styles" && !noWarn) {
      this.varError(cssName, variable.defaultValue);
    }
    const unsubscribe = _observeResize(this.beans, sizeEl, () => {
      const newMeasurement = this.measureSizeEl(variable);
      if (newMeasurement === "detached" || newMeasurement === "no-styles") {
        return;
      }
      this.lastKnownValues.set(variable, newMeasurement === "no-length" ? variable.defaultValue : newMeasurement);
      if (newMeasurement !== lastMeasurement) {
        lastMeasurement = newMeasurement;
        this.fireStylesChangedEvent(variable.changeKey);
      }
    });
    this.addDestroyFunc(() => unsubscribe());
    return sizeEl;
  }
  setSizeElStyles(sizeEl, variable) {
    const { changeKey, type } = variable;
    let cssName = paramToVariableName(changeKey);
    if (type === "border") {
      if (cssName.endsWith("-width")) {
        cssName = cssName.slice(0, -6);
      }
      sizeEl.className = "ag-measurement-element-border";
      sizeEl.style.paddingLeft = "1px";
      sizeEl.style.setProperty(
        "--ag-internal-measurement-border",
        `var(${cssName}, solid ${NO_VALUE_SENTINEL}px)`
      );
    } else {
      sizeEl.style.width = `calc(var(${cssName}, ${NO_VALUE_SENTINEL}px) + 1px)`;
    }
    return cssName;
  }
  handleThemeChange() {
    const newTheme = this.resolveTheme();
    if (newTheme !== this.theme) {
      this.handleNewTheme(newTheme);
    }
    this.postProcessThemeChange(this.gos.get("theme"));
  }
  getThemeType() {
    return this.theme._type;
  }
  resolveTheme() {
    const themeProperty = this.gos.get("theme");
    if (themeProperty !== "legacy") {
      const theme = themeProperty ?? this.getDefaultTheme();
      if (theme instanceof ThemeImpl || _isStaticCssTheme(theme)) {
        return theme;
      }
      this.themeError(theme);
    }
    return new LegacyTheme(this.eRootDiv, () => this.fireStylesChangedEvent("theme"));
  }
  handleNewTheme(newTheme) {
    const { eStyleContainer, cssLayer, styleNonce, globalCSS } = this;
    this.theme?._stopUse?.();
    this.theme = newTheme;
    if (newTheme._type !== "legacy" && !_isStyleInjectionDisabled()) {
      uninstallLegacyCSS();
    }
    if (this.getThemeType() === "theming-api") {
      _injectCoreAndModuleCSS(eStyleContainer, cssLayer, styleNonce, this.getAdditionalCss());
      for (const [css, debugId] of globalCSS) {
        _injectGlobalCSS(css, eStyleContainer, debugId, cssLayer, 0, styleNonce);
      }
    } else {
      _unregisterInstanceUsingThemingAPI(this);
    }
    newTheme._startUse?.({
      environment: this,
      styleContainer: eStyleContainer,
      cssLayer,
      nonce: styleNonce,
      loadThemeGoogleFonts: this.gos.get("loadThemeGoogleFonts")
    });
    this.fireStylesChangedEvent("theme");
  }
  fireStylesChangedEvent(change) {
    this.eventSvc.dispatchEvent({
      type: "stylesChanged",
      [`${change}Changed`]: true
    });
  }
  // overridden by studio
  initStyledRoot() {
    const legacyThemeClassesInherited = true;
    this.addDestroyFunc(
      _initStyledRootFromInnerOfThreeElements(
        this,
        this.eRootDiv,
        void 0,
        this.beans.hasAncestorStyledRoot,
        legacyThemeClassesInherited
      )
    );
  }
};
var NO_VALUE_SENTINEL = 15538;
var warnOnAttachToShadowRoot = (el, errorCallback, onDestroy) => {
  let retries = 60;
  const interval = setInterval(() => {
    if (typeof ShadowRoot !== "undefined" && el.getRootNode() instanceof ShadowRoot) {
      errorCallback();
      clearInterval(interval);
    }
    if (el.isConnected || --retries < 0) {
      clearInterval(interval);
    }
  }, 1e3);
  onDestroy(() => clearInterval(interval));
};

// packages/ag-stack/src/core/baseRegistry.ts
var BaseRegistry = class extends AgAbstractBean {
  constructor() {
    super(...arguments);
    this.beanName = "registry";
  }
  registerDynamicBeans(dynamicBeans) {
    if (dynamicBeans) {
      this.dynamicBeans ?? (this.dynamicBeans = {});
      for (const name of Object.keys(dynamicBeans)) {
        this.dynamicBeans[name] = dynamicBeans[name];
      }
    }
  }
  createDynamicBean(name, mandatory, ...args) {
    if (!this.dynamicBeans) {
      throw this.createDynamicError(name, true);
    }
    const BeanClass = this.dynamicBeans[name];
    if (BeanClass == null) {
      if (mandatory) {
        throw this.createDynamicError(name, false);
      }
      return void 0;
    }
    return new BeanClass(...args);
  }
};

// packages/ag-stack/src/events/baseEventService.ts
var BaseEventService = class extends AgAbstractBean {
  constructor() {
    super(...arguments);
    this.beanName = "eventSvc";
    this.eventServiceType = "global";
    this.globalSvc = new LocalEventService();
    /** A host that adds the common fields only to what reaches consumer code turns this off. */
    this.addCommonToEvents = true;
  }
  addListener(eventType, listener, async) {
    this.globalSvc.addEventListener(eventType, listener, async);
  }
  removeListener(eventType, listener, async) {
    this.globalSvc.removeEventListener(eventType, listener, async);
  }
  /** `eventTypes` limits the listener to those types, `exceptEventTypes` keeps those from it. */
  addGlobalListener(listener, async = false, eventTypes, exceptEventTypes) {
    this.globalSvc.addGlobalListener(listener, async, eventTypes, exceptEventTypes);
  }
  removeGlobalListener(listener, async = false) {
    this.globalSvc.removeGlobalListener(listener, async);
  }
  dispatchEvent(event) {
    this.globalSvc.dispatchEvent(this.addCommonToEvents ? this.gos.addCommon(event) : event);
  }
  /** Like `dispatchEvent`, but a sync listener that throws does not stop later ones; returns the errors thrown, in order. */
  dispatchEventCollectingErrors(event) {
    return this.globalSvc.dispatchEventCollectingErrors(
      this.addCommonToEvents ? this.gos.addCommon(event) : event
    );
  }
};

// packages/ag-stack/src/utils/focus.ts
var FOCUS_MANAGED_CLASS = "ag-focus-managed";
var keyboardModeActive = false;
var instanceCount = 0;
function addKeyboardModeEvents(doc) {
  if (instanceCount > 0) {
    return;
  }
  doc.addEventListener("keydown", toggleKeyboardMode);
  doc.addEventListener("mousedown", toggleKeyboardMode);
}
function removeKeyboardModeEvents(doc) {
  if (instanceCount > 0) {
    return;
  }
  doc.removeEventListener("keydown", toggleKeyboardMode);
  doc.removeEventListener("mousedown", toggleKeyboardMode);
}
function toggleKeyboardMode(event) {
  const isKeyboardActive = keyboardModeActive;
  const isKeyboardEvent = event.type === "keydown";
  if (isKeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
  }
  if (isKeyboardActive === isKeyboardEvent) {
    return;
  }
  keyboardModeActive = isKeyboardEvent;
}
function _registerKeyboardFocusEvents(beans) {
  const eDocument = _getDocument(beans);
  addKeyboardModeEvents(eDocument);
  instanceCount++;
  return () => {
    instanceCount--;
    removeKeyboardModeEvents(eDocument);
  };
}
function _isKeyboardMode() {
  return keyboardModeActive;
}
function _resetKeyboardMode() {
  keyboardModeActive = false;
}
function _findFocusableElements(rootNode, exclude, onlyUnmanaged = false) {
  const focusableString = FOCUSABLE_SELECTOR;
  let excludeString = FOCUSABLE_EXCLUDE;
  if (exclude) {
    excludeString += ", " + exclude;
  }
  if (onlyUnmanaged) {
    excludeString += ', [tabindex="-1"]';
  }
  const nodes = Array.prototype.slice.apply(rootNode.querySelectorAll(focusableString)).filter((node) => {
    return _isVisible(node);
  });
  const excludeNodes = new Set(rootNode.querySelectorAll(excludeString));
  return excludeNodes.size ? nodes.filter((element) => !excludeNodes.has(element)) : nodes;
}
function _removeNonTabStopRadios(rootNode, elements, activeEl = rootNode.getRootNode().activeElement) {
  const groups = /* @__PURE__ */ new Map();
  for (let i = 0, len = elements.length; i < len; ++i) {
    const radio = elements[i];
    if (!isNamedRadio(radio) || !radio.checked && radio !== activeEl) {
      continue;
    }
    const { form, name } = radio;
    let groupsInForm = groups.get(form);
    if (!groupsInForm) {
      groupsInForm = /* @__PURE__ */ new Map();
      groups.set(form, groupsInForm);
    }
    if (radio === activeEl || !groupsInForm.has(name)) {
      groupsInForm.set(name, radio);
    }
  }
  return groups.size ? elements.filter((element) => {
    const tabStop = isNamedRadio(element) ? groups.get(element.form)?.get(element.name) : null;
    return !tabStop || tabStop === element;
  }) : elements;
}
function _getTabOrderedElements(root, activeEl) {
  return _removeNonTabStopRadios(
    root,
    _findFocusableElements(root).filter((element) => element.tabIndex >= 0),
    activeEl
  ).sort((a, b) => (a.tabIndex || Number.MAX_SAFE_INTEGER) - (b.tabIndex || Number.MAX_SAFE_INTEGER));
}
function isNamedRadio(element) {
  return element.tagName === "INPUT" && element.type === "radio" && !!element.name;
}
function _focusInto(rootNode, up = false, onlyUnmanaged = false, excludeTabGuards = false) {
  const focusableElements = _removeNonTabStopRadios(
    rootNode,
    _findFocusableElements(rootNode, excludeTabGuards ? ".ag-tab-guard" : null, onlyUnmanaged)
  );
  const toFocus = up ? _last(focusableElements) : focusableElements[0];
  if (toFocus) {
    toFocus.focus({ preventScroll: true });
    return true;
  }
  return false;
}
function _focusIntoTabbableFirst(rootNode, up = false, excludeOwnTabGuards = false) {
  let candidates = _findFocusableElements(rootNode, ":disabled, [inert], [inert] *");
  if (excludeOwnTabGuards) {
    candidates = candidates.filter(
      (element) => !element.classList.contains("ag-tab-guard") || isEnterableNestedTabGuard(element, rootNode)
    );
  }
  const tabbable = candidates.filter((element) => element.tabIndex >= 0);
  const pool = tabbable.length ? tabbable : candidates.filter((element) => {
    const managedRoot = element.closest(`.${FOCUS_MANAGED_CLASS}`);
    return managedRoot !== null && rootNode.contains(managedRoot);
  });
  const root = _getElementRootNode(rootNode);
  const previous = root.activeElement;
  const tabStops = _removeNonTabStopRadios(rootNode, pool, previous);
  for (let i = 0, len = tabStops.length; i < len; ++i) {
    const toFocus = tabStops[up ? len - 1 - i : i];
    _scrollVerticallyToShow(toFocus, rootNode);
    toFocus.focus({ preventScroll: true });
    const active = root.activeElement;
    if (active === toFocus || active && active !== previous && active !== rootNode.ownerDocument.body) {
      return true;
    }
  }
  return false;
}
function isEnterableNestedTabGuard(guard, rootNode) {
  const guardedElement = guard.parentElement;
  return guardedElement !== null && guardedElement !== rootNode && _findFocusableElements(guardedElement, ".ag-tab-guard").length > 0;
}
function _findNextFocusableElement(params) {
  const { beans, rootNode, onlyManaged, onlyUnmanaged, backwards } = params;
  const activeEl = _getActiveDomElement(beans);
  let focusable = _findFocusableElements(rootNode, onlyManaged ? ':not([tabindex="-1"])' : null);
  if (onlyUnmanaged) {
    focusable = focusable.filter((el) => el === activeEl || _getTabIndex(el) !== "-1");
  }
  focusable = _removeNonTabStopRadios(rootNode, focusable);
  const activeIndex = onlyManaged ? focusable.findIndex((el) => el.contains(activeEl)) : focusable.indexOf(activeEl);
  const nextIndex = activeIndex + (backwards ? -1 : 1);
  if (nextIndex < 0 || nextIndex >= focusable.length) {
    return null;
  }
  return focusable[nextIndex];
}
function _findTabbableParent(node, limit = 5) {
  let counter = 0;
  while (node && _getTabIndex(node) === null && ++counter <= limit) {
    node = node.parentElement;
  }
  if (_getTabIndex(node) === null) {
    return null;
  }
  return node;
}
function _scrollHorizontallyToShow(target) {
  let container = target;
  while (container && !_canScrollHorizontally(container)) {
    const parentEl = container.parentElement;
    container = parentEl?.className.startsWith("ag-") ? parentEl : null;
  }
  if (!container) {
    return;
  }
  if (target === _findFocusableElements(container, null, true)[0]) {
    container.scrollLeft = 0;
  }
  const c = container.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  if (t.left < c.left) {
    container.scrollLeft -= c.left - t.left;
  } else if (t.right > c.right) {
    container.scrollLeft += t.right - c.right;
  }
}
function _canScrollHorizontally(el) {
  const overflowX = getComputedStyle(el).overflowX;
  return overflowX === "auto" || overflowX === "scroll";
}
function _scrollVerticallyToShow(target, root) {
  for (let container = target.parentElement; container; container = container.parentElement) {
    const overflowY = getComputedStyle(container).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") {
      const c = container.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      if (t.top < c.top) {
        container.scrollTop -= c.top - t.top;
      } else if (t.bottom > c.bottom) {
        container.scrollTop += t.bottom - c.bottom;
      }
    }
    if (container === root) {
      return;
    }
  }
}

// packages/ag-stack/src/focus/agManagedFocusFeature.ts
var AgManagedFocusFeature = class extends AgAbstractBean {
  constructor(eFocusable, stopPropagationCallbacks = {
    isStopPropagation: () => false,
    stopPropagation: () => {
    }
  }, callbacks = {}) {
    super();
    this.eFocusable = eFocusable;
    this.stopPropagationCallbacks = stopPropagationCallbacks;
    this.callbacks = callbacks;
    this.callbacks = {
      shouldStopEventPropagation: () => false,
      onTabKeyDown: (e) => {
        if (e.defaultPrevented) {
          return;
        }
        const nextRoot = _findNextFocusableElement({
          beans: this.beans,
          rootNode: this.eFocusable,
          backwards: e.shiftKey
        });
        if (!nextRoot) {
          return;
        }
        nextRoot.focus();
        e.preventDefault();
      },
      ...callbacks
    };
  }
  postConstruct() {
    const {
      eFocusable,
      callbacks: { onFocusIn, onFocusOut }
    } = this;
    eFocusable.classList.add(FOCUS_MANAGED_CLASS);
    this.addKeyDownListeners(eFocusable);
    if (onFocusIn) {
      _addManagedElementListeners(this, eFocusable, { focusin: onFocusIn });
    }
    if (onFocusOut) {
      _addManagedElementListeners(this, eFocusable, { focusout: onFocusOut });
    }
  }
  addKeyDownListeners(eGui) {
    _addManagedElementListeners(this, eGui, {
      keydown: (e) => {
        if (e.defaultPrevented || this.stopPropagationCallbacks.isStopPropagation(e)) {
          return;
        }
        const { callbacks } = this;
        if (callbacks.shouldStopEventPropagation(e)) {
          this.stopPropagationCallbacks.stopPropagation(e);
          return;
        }
        if (e.key === KeyCode.TAB) {
          callbacks.onTabKeyDown(e);
        } else if (callbacks.handleKeyDown) {
          callbacks.handleKeyDown(e);
        }
      }
    });
  }
};

// packages/ag-stack/src/focus/tabGuardCtrl.ts
var TabGuardClassNames = {
  TAB_GUARD: "ag-tab-guard",
  TAB_GUARD_TOP: "ag-tab-guard-top",
  TAB_GUARD_BOTTOM: "ag-tab-guard-bottom"
};
var AgTabGuardCtrl = class extends AgAbstractBean {
  constructor(params, stopPropagationCallbacks) {
    super();
    this.stopPropagationCallbacks = stopPropagationCallbacks;
    this.skipTabGuardFocus = false;
    this.forcingFocusOut = false;
    this.lastFocusedElementInside = null;
    // Used when `isFocusableContainer` enabled
    this.allowFocus = false;
    const {
      comp,
      eTopGuard,
      eBottomGuard,
      focusTrapActive,
      forceFocusOutWhenTabGuardsAreEmpty,
      isFocusableContainer,
      focusInnerElement,
      onFocusIn,
      onFocusOut,
      onGuardFocusedFromInside,
      shouldStopEventPropagation,
      onTabKeyDown,
      handleKeyDown,
      isEmpty,
      eFocusableElement
    } = params;
    this.comp = comp;
    this.eTopGuard = eTopGuard;
    this.eBottomGuard = eBottomGuard;
    this.providedFocusInnerElement = focusInnerElement;
    this.eFocusableElement = eFocusableElement;
    this.focusTrapActive = focusTrapActive ?? false;
    this.forceFocusOutWhenTabGuardsAreEmpty = !!forceFocusOutWhenTabGuardsAreEmpty;
    this.isFocusableContainer = !!isFocusableContainer;
    this.providedFocusIn = onFocusIn;
    this.providedFocusOut = onFocusOut;
    this.providedOnGuardFocusedFromInside = onGuardFocusedFromInside;
    this.providedShouldStopEventPropagation = shouldStopEventPropagation;
    this.providedOnTabKeyDown = onTabKeyDown;
    this.providedHandleKeyDown = handleKeyDown;
    this.providedIsEmpty = isEmpty;
  }
  postConstruct() {
    this.createManagedBean(
      new AgManagedFocusFeature(this.eFocusableElement, this.stopPropagationCallbacks, {
        shouldStopEventPropagation: () => this.shouldStopEventPropagation(),
        onTabKeyDown: (e) => this.onTabKeyDown(e),
        handleKeyDown: (e) => this.handleKeyDown(e),
        onFocusIn: (e) => this.onFocusIn(e),
        onFocusOut: (e) => this.onFocusOut(e)
      })
    );
    this.activateTabGuards();
    for (const guard of [this.eTopGuard, this.eBottomGuard]) {
      _addManagedElementListeners(this, guard, { focus: this.onFocus.bind(this) });
    }
  }
  handleKeyDown(e) {
    if (this.providedHandleKeyDown) {
      this.providedHandleKeyDown(e);
    }
  }
  tabGuardsAreActive() {
    return !!this.eTopGuard && this.eTopGuard.hasAttribute("tabIndex");
  }
  shouldStopEventPropagation() {
    if (this.providedShouldStopEventPropagation) {
      return this.providedShouldStopEventPropagation();
    }
    return false;
  }
  activateTabGuards() {
    if (this.forcingFocusOut) {
      return;
    }
    const tabIndex = this.focusTrapActive === "native" ? 0 : this.gos.get("tabIndex");
    this.comp.setTabIndex(tabIndex.toString());
  }
  deactivateTabGuards() {
    this.comp.setTabIndex();
  }
  onFocus(e) {
    if (this.isFocusableContainer && !this.eFocusableElement.contains(e.relatedTarget)) {
      if (!this.allowFocus) {
        this.findNextElementOutsideAndFocus(e.target === this.eBottomGuard);
        return;
      }
    }
    if (this.skipTabGuardFocus) {
      this.skipTabGuardFocus = false;
      return;
    }
    if (this.forceFocusOutWhenTabGuardsAreEmpty) {
      const isEmpty = this.providedIsEmpty ? this.providedIsEmpty() : _findFocusableElements(this.eFocusableElement, ".ag-tab-guard").length === 0;
      if (isEmpty) {
        this.findNextElementOutsideAndFocus(e.target === this.eBottomGuard);
        return;
      }
    }
    if (this.isFocusableContainer && this.eFocusableElement.contains(e.relatedTarget)) {
      const fromBottom2 = e.target === this.eBottomGuard;
      const focusHandled = this.providedOnGuardFocusedFromInside?.(fromBottom2);
      if (focusHandled === true && _getActiveDomElement(this.beans) === e.target) {
        const relatedTarget = e.relatedTarget;
        const focusTarget = relatedTarget.classList.contains(TabGuardClassNames.TAB_GUARD) ? this.lastFocusedElementInside : relatedTarget;
        focusTarget?.focus();
      } else if (focusHandled === false) {
        this.findNextElementOutsideAndFocus(!fromBottom2);
      }
      return;
    }
    if (this.focusTrapActive === "native") {
      this.focusNextInTrap(e);
      return;
    }
    const fromBottom = e.target === this.eBottomGuard;
    const hasFocusedInnerElement = this.providedFocusInnerElement ? this.providedFocusInnerElement(fromBottom) : this.focusInnerElement(fromBottom);
    if (!hasFocusedInnerElement && this.forceFocusOutWhenTabGuardsAreEmpty) {
      this.findNextElementOutsideAndFocus(e.target === this.eBottomGuard);
    }
  }
  focusNextInTrap(e) {
    const root = this.eFocusableElement;
    const fromBottom = e.target === this.eBottomGuard;
    const previous = e.relatedTarget;
    const elements = _getTabOrderedElements(root, previous).filter(
      (element) => !this.isTabGuard(element) && (element === previous || !element.classList.contains(TabGuardClassNames.TAB_GUARD) || !element.parentElement?.contains(previous))
    );
    const backwards = root.contains(previous) ? !fromBottom : fromBottom;
    const index = previous ? elements.indexOf(previous) : -1;
    let nextIndex = backwards ? elements.length - 1 : 0;
    if (index >= 0) {
      nextIndex = (index + (backwards ? -1 : 1) + elements.length) % elements.length;
    }
    if (elements.length) {
      elements[nextIndex].focus({ preventScroll: true });
    } else if (previous && root.contains(previous)) {
      previous.focus({ preventScroll: true });
    }
  }
  findNextElementOutsideAndFocus(up, excludeElements) {
    const focusableEls = _getTabOrderedElements(_getDocument(this.beans).body);
    const tabGuard = up ? this.eTopGuard : this.eBottomGuard;
    const index = focusableEls.indexOf(tabGuard);
    if (index === -1) {
      return false;
    }
    const step = up ? -1 : 1;
    for (let currentIndex = index + step; currentIndex >= 0 && currentIndex < focusableEls.length; currentIndex += step) {
      const focusTarget = focusableEls[currentIndex];
      if (!excludeElements?.some((excludeElement) => excludeElement.contains(focusTarget))) {
        focusTarget.focus();
        return true;
      }
    }
    return false;
  }
  onFocusIn(e) {
    if (this.focusTrapActive || this.forcingFocusOut) {
      return;
    }
    const target = e.target;
    if (!target.classList.contains(TabGuardClassNames.TAB_GUARD)) {
      this.lastFocusedElementInside = target;
    }
    if (this.providedFocusIn) {
      this.providedFocusIn(e);
    }
    if (!this.isFocusableContainer) {
      this.deactivateTabGuards();
    }
  }
  onFocusOut(e) {
    if (this.focusTrapActive) {
      return;
    }
    if (this.providedFocusOut) {
      this.providedFocusOut(e);
    }
    if (!this.eFocusableElement.contains(e.relatedTarget)) {
      this.activateTabGuards();
    }
  }
  onTabKeyDown(e) {
    if (this.providedOnTabKeyDown) {
      this.providedOnTabKeyDown(e);
      return;
    }
    if (this.focusTrapActive === "native" && !e.defaultPrevented) {
      this.comp.setTabIndex(Math.max(0, e.target.tabIndex).toString());
      return;
    }
    if (this.focusTrapActive) {
      return;
    }
    if (e.defaultPrevented) {
      return;
    }
    const tabGuardsAreActive = this.tabGuardsAreActive();
    if (tabGuardsAreActive) {
      this.deactivateTabGuards();
    }
    const nextRoot = this.getNextFocusableElement(e.shiftKey);
    if (tabGuardsAreActive) {
      setTimeout(() => this.activateTabGuards(), 0);
    }
    if (!nextRoot) {
      return;
    }
    nextRoot.focus();
    e.preventDefault();
  }
  focusInnerElement(fromBottom = false) {
    const focusable = _removeNonTabStopRadios(
      this.eFocusableElement,
      _findFocusableElements(this.eFocusableElement)
    );
    if (this.tabGuardsAreActive()) {
      focusable.splice(0, 1);
      focusable.splice(-1, 1);
    }
    if (!focusable.length) {
      return false;
    }
    focusable[fromBottom ? focusable.length - 1 : 0].focus({ preventScroll: true });
    return true;
  }
  getNextFocusableElement(backwards) {
    return _findNextFocusableElement({ beans: this.beans, rootNode: this.eFocusableElement, backwards });
  }
  forceFocusOutOfContainer(up = false) {
    if (this.forcingFocusOut && this.isTabGuard(_getActiveDomElement(this.beans))) {
      return;
    }
    const tabGuardToFocus = up ? this.eTopGuard : this.eBottomGuard;
    this.forcingFocusOut = false;
    this.activateTabGuards();
    this.skipTabGuardFocus = true;
    this.forcingFocusOut = true;
    tabGuardToFocus.focus();
    window.setTimeout(() => {
      if (this.destroyed) {
        return;
      }
      this.forcingFocusOut = false;
      this.activateTabGuards();
    });
  }
  focusNextElementOutsideContainer(up, excludeElements) {
    return this.findNextElementOutsideAndFocus(up, excludeElements);
  }
  isTabGuard(element, bottom) {
    return element === this.eTopGuard && !bottom || element === this.eBottomGuard && (bottom ?? true);
  }
  setAllowFocus(allowFocus) {
    this.allowFocus = allowFocus;
  }
};

// packages/ag-stack/src/focus/agTabGuardFeature.ts
var AgTabGuardFeature = class extends AgAbstractBean {
  constructor(comp, stopPropagationCallbacks) {
    super();
    this.comp = comp;
    this.stopPropagationCallbacks = stopPropagationCallbacks;
  }
  initialiseTabGuard(params) {
    this.eTopGuard = this.createTabGuard("top");
    this.eBottomGuard = this.createTabGuard("bottom");
    this.eFocusableElement = this.comp.getFocusableElement();
    const { eTopGuard, eBottomGuard, eFocusableElement, stopPropagationCallbacks } = this;
    const tabGuards = [eTopGuard, eBottomGuard];
    const compProxy = {
      setTabIndex: (tabIndex) => {
        for (const tabGuard of tabGuards) {
          if (tabIndex == null) {
            tabGuard.removeAttribute("tabindex");
          } else {
            tabGuard.setAttribute("tabindex", tabIndex);
          }
        }
      }
    };
    this.addTabGuards(eTopGuard, eBottomGuard);
    const {
      focusTrapActive = false,
      onFocusIn,
      onFocusOut,
      onGuardFocusedFromInside,
      focusInnerElement,
      handleKeyDown,
      onTabKeyDown,
      shouldStopEventPropagation,
      isEmpty,
      forceFocusOutWhenTabGuardsAreEmpty,
      isFocusableContainer
    } = params;
    this.tabGuardCtrl = this.createManagedBean(
      new AgTabGuardCtrl(
        {
          comp: compProxy,
          focusTrapActive,
          eTopGuard,
          eBottomGuard,
          eFocusableElement,
          onFocusIn,
          onFocusOut,
          onGuardFocusedFromInside,
          focusInnerElement,
          handleKeyDown,
          onTabKeyDown,
          shouldStopEventPropagation,
          isEmpty,
          forceFocusOutWhenTabGuardsAreEmpty,
          isFocusableContainer
        },
        stopPropagationCallbacks
      )
    );
  }
  getTabGuardCtrl() {
    return this.tabGuardCtrl;
  }
  createTabGuard(side) {
    const tabGuard = _getDocument(this.beans).createElement("div");
    const cls = side === "top" ? TabGuardClassNames.TAB_GUARD_TOP : TabGuardClassNames.TAB_GUARD_BOTTOM;
    tabGuard.classList.add(TabGuardClassNames.TAB_GUARD, cls);
    _setAriaHidden(tabGuard, true);
    return tabGuard;
  }
  addTabGuards(topTabGuard, bottomTabGuard) {
    const eFocusableElement = this.eFocusableElement;
    eFocusableElement.prepend(topTabGuard);
    eFocusableElement.append(bottomTabGuard);
  }
  removeAllChildrenExceptTabGuards() {
    const tabGuards = [this.eTopGuard, this.eBottomGuard];
    _clearElement(this.comp.getFocusableElement());
    this.addTabGuards(...tabGuards);
  }
  forceFocusOutOfContainer(up = false) {
    this.tabGuardCtrl.forceFocusOutOfContainer(up);
  }
  focusNextElementOutsideContainer(up, excludeElements) {
    return this.tabGuardCtrl.focusNextElementOutsideContainer(up, excludeElements);
  }
  appendChild(appendChild, newChild, container) {
    if (!_isNodeOrElement(newChild)) {
      newChild = newChild.getGui();
    }
    const { eBottomGuard: bottomTabGuard } = this;
    if (bottomTabGuard) {
      bottomTabGuard.before(newChild);
    } else {
      appendChild(newChild, container);
    }
  }
  destroy() {
    const { eTopGuard, eBottomGuard } = this;
    _removeFromParent(eTopGuard);
    _removeFromParent(eBottomGuard);
    super.destroy();
  }
};

// packages/ag-stack/src/focus/agTabGuardComp.ts
var AgTabGuardComp = class extends AgAbstractComponent {
  initialiseTabGuard(params, stopPropagationCallbacks) {
    this.tabGuardFeature = this.createManagedBean(new AgTabGuardFeature(this, stopPropagationCallbacks));
    this.tabGuardFeature.initialiseTabGuard(params);
  }
  forceFocusOutOfContainer(up = false) {
    this.tabGuardFeature.forceFocusOutOfContainer(up);
  }
  focusNextElementOutsideContainer(up, excludeElements) {
    return this.tabGuardFeature.focusNextElementOutsideContainer(up, excludeElements);
  }
  appendChild(newChild, container) {
    this.tabGuardFeature.appendChild(super.appendChild.bind(this), newChild, container);
  }
};

// packages/ag-stack/src/popup/agPopupComponent.ts
var AgPopupComponent = class extends AgAbstractComponent {
  isPopup() {
    return true;
  }
  setParentComponent(container) {
    container.addCss("ag-has-popup");
    super.setParentComponent(container);
  }
  destroy() {
    const parentComp = this.parentComponent;
    const hasParent = parentComp?.isAlive();
    if (hasParent) {
      parentComp.getGui().classList.remove("ag-has-popup");
    }
    super.destroy();
  }
};

// packages/ag-stack/src/popup/popupPositionUtils.ts
var MIRRORED_ANCHORS = {
  tl: "tr",
  tr: "tl",
  l: "r",
  r: "l",
  bl: "br",
  br: "bl"
};
function getRectSize(rect) {
  return {
    width: rect.right - rect.left,
    height: rect.bottom - rect.top
  };
}
function fitsWithinBounds(position, targetSize, boundsSize) {
  return position.x >= 0 && position.y >= 0 && position.x + targetSize.width <= boundsSize.width && position.y + targetSize.height <= boundsSize.height;
}
function toRelativeRect(rect, parentRect) {
  return {
    top: rect.top - parentRect.top,
    left: rect.left - parentRect.left,
    right: rect.right - parentRect.left,
    bottom: rect.bottom - parentRect.top
  };
}
function computeAlignedPosition(referenceRect, targetSize, alignment, gap = 0) {
  const [targetAnchor, refAnchor] = alignment.split("-");
  const ref = getAnchorPoint(referenceRect, refAnchor);
  const offset = getAnchorOffset(targetSize, targetAnchor);
  const gapDir = getGapDirection(targetAnchor, refAnchor);
  return {
    x: ref.x - offset.x + gapDir.dx * gap,
    y: ref.y - offset.y + gapDir.dy * gap
  };
}
function findBestPlacement(referenceRect, targetSize, parentSize, placements, gapOrOptions = 0) {
  const { gap, enableRtl, mirrorPlacementsInRtl, fallback } = normaliseFindBestPlacementOptions(gapOrOptions);
  const effectivePlacements = getEffectivePlacements(placements, enableRtl, mirrorPlacementsInRtl);
  let best;
  let leastOverflow = Infinity;
  for (const alignment of effectivePlacements) {
    const size2 = typeof targetSize === "function" ? targetSize(alignment) : targetSize;
    const { width, height } = size2;
    const maxX = Math.max(parentSize.width - width, 0);
    const maxY = Math.max(parentSize.height - height, 0);
    const pos = computeAlignedPosition(referenceRect, size2, alignment, gap);
    const clampedX = Math.min(Math.max(pos.x, 0), maxX);
    const clampedY = Math.min(Math.max(pos.y, 0), maxY);
    if (fallback === "leastOverflow") {
      const [targetAnchor, refAnchor] = alignment.split("-");
      const { dx, dy } = getGapDirection(targetAnchor, refAnchor);
      const overflow = Math.max(
        0,
        dx < 0 ? -pos.x : 0,
        dx > 0 ? pos.x + width - parentSize.width : 0,
        dy < 0 ? -pos.y : 0,
        dy > 0 ? pos.y + height - parentSize.height : 0
      );
      if (overflow < leastOverflow) {
        best = { x: clampedX, y: clampedY, alignment };
        leastOverflow = overflow;
      }
      if (overflow === 0) {
        return best;
      }
      continue;
    }
    const noOverlap = clampedX + width <= referenceRect.left || clampedX >= referenceRect.right || clampedY + height <= referenceRect.top || clampedY >= referenceRect.bottom;
    if (noOverlap) {
      return { x: clampedX, y: clampedY, alignment };
    }
  }
  if (best) {
    return best;
  }
  const size = typeof targetSize === "function" ? targetSize(effectivePlacements[0]) : targetSize;
  const first = computeAlignedPosition(referenceRect, size, effectivePlacements[0], gap);
  return {
    x: Math.min(Math.max(first.x, 0), Math.max(parentSize.width - size.width, 0)),
    y: Math.min(Math.max(first.y, 0), Math.max(parentSize.height - size.height, 0)),
    alignment: effectivePlacements[0]
  };
}
function getEffectivePlacements(placements, enableRtl = false, mirrorPlacementsInRtl = true) {
  if (!enableRtl || !mirrorPlacementsInRtl) {
    return placements;
  }
  return placements.map(mirrorAlignment);
}
function getAnchorPoint(rect, anchor) {
  const cx = (rect.left + rect.right) / 2;
  const cy = (rect.top + rect.bottom) / 2;
  switch (anchor) {
    case "tl":
      return { x: rect.left, y: rect.top };
    case "tc":
      return { x: cx, y: rect.top };
    case "tr":
      return { x: rect.right, y: rect.top };
    case "l":
      return { x: rect.left, y: cy };
    case "c":
      return { x: cx, y: cy };
    case "r":
      return { x: rect.right, y: cy };
    case "bl":
      return { x: rect.left, y: rect.bottom };
    case "bc":
      return { x: cx, y: rect.bottom };
    case "br":
      return { x: rect.right, y: rect.bottom };
  }
}
function getAnchorOffset(size, anchor) {
  return getAnchorPoint({ top: 0, left: 0, right: size.width, bottom: size.height }, anchor);
}
function getGapDirection(targetAnchor, refAnchor) {
  const th = anchorH(targetAnchor);
  const rh = anchorH(refAnchor);
  const tv = anchorV(targetAnchor);
  const rv = anchorV(refAnchor);
  return {
    dx: Math.sign(rh - th),
    dy: Math.sign(rv - tv)
  };
}
function normaliseFindBestPlacementOptions(gapOrOptions) {
  if (typeof gapOrOptions === "number") {
    return {
      gap: gapOrOptions,
      enableRtl: false,
      mirrorPlacementsInRtl: true,
      fallback: "first"
    };
  }
  return {
    gap: gapOrOptions.gap ?? 0,
    enableRtl: gapOrOptions.enableRtl ?? false,
    mirrorPlacementsInRtl: gapOrOptions.mirrorPlacementsInRtl ?? true,
    fallback: gapOrOptions.fallback ?? "first"
  };
}
function mirrorAlignment(alignment) {
  const [targetAnchor, referenceAnchor] = alignment.split("-");
  return `${mirrorAnchor(targetAnchor)}-${mirrorAnchor(referenceAnchor)}`;
}
function mirrorAnchor(anchor) {
  return MIRRORED_ANCHORS[anchor] ?? anchor;
}
function anchorH(anchor) {
  const ch = anchor.length === 2 ? anchor[1] : anchor;
  if (ch === "l") {
    return -1;
  }
  if (ch === "r") {
    return 1;
  }
  return 0;
}
function anchorV(anchor) {
  if (anchor.length === 1) {
    return 0;
  }
  if (anchor.startsWith("t")) {
    return -1;
  }
  if (anchor.startsWith("b")) {
    return 1;
  }
  return 0;
}

// packages/ag-stack/src/popup/basePopupService.ts
var instanceIdSeq = 0;
var WAIT_FOR_POPUP_CONTENT_RESIZE = 200;
var BasePopupService = class extends AgAbstractBean {
  constructor() {
    super(...arguments);
    this.beanName = "popupSvc";
    this.popupList = [];
  }
  destroy() {
    for (const popup of this.popupList.slice()) {
      popup.hideFunc({ forceHide: true });
    }
    super.destroy();
  }
  getPopupParent() {
    const ePopupParent = this.gos.get("popupParent");
    if (ePopupParent) {
      return ePopupParent;
    }
    return this.getDefaultPopupParent();
  }
  positionPopupUnderMouseEvent(params) {
    const { ePopup, nudgeX, nudgeY, skipObserver } = params;
    this.positionPopup({
      ePopup,
      nudgeX,
      nudgeY,
      keepWithinBounds: true,
      skipObserver,
      updatePosition: () => this.calculatePointerAlign(params.mouseEvent),
      postProcessCallback: () => this.callPostProcessPopup(params.additionalParams, params.type, params.ePopup, null, params.mouseEvent)
    });
  }
  calculatePointerAlign(e) {
    const parentRect = this.getParentRect();
    return {
      x: e.clientX - parentRect.left,
      y: e.clientY - parentRect.top
    };
  }
  positionPopupByComponent(params) {
    const {
      ePopup,
      nudgeX,
      nudgeY,
      keepWithinBounds,
      eventSource,
      alignSide = "left",
      position = "over",
      type
    } = params;
    const sourceRect = eventSource.getBoundingClientRect();
    const parentRect = this.getParentRect();
    this.setAlignedTo(eventSource, ePopup);
    const updatePosition = () => {
      const relativeRect = toRelativeRect(sourceRect, parentRect);
      const targetSize = { width: ePopup.offsetWidth, height: ePopup.offsetHeight };
      const right = alignSide === "right";
      if (position === "over") {
        this.setAlignedStyles(ePopup, "over");
        return computeAlignedPosition(relativeRect, targetSize, right ? "tr-tr" : "tl-tl");
      }
      this.setAlignedStyles(ePopup, "under");
      const side = this.shouldRenderUnderOrAbove(ePopup, sourceRect, parentRect, params.nudgeY || 0);
      if (side === "under") {
        return computeAlignedPosition(relativeRect, targetSize, right ? "tr-br" : "tl-bl");
      }
      const pos = computeAlignedPosition(relativeRect, targetSize, right ? "br-tr" : "bl-tl");
      pos.y -= (nudgeY || 0) * 2;
      return pos;
    };
    this.positionPopup({
      ePopup,
      nudgeX,
      nudgeY,
      keepWithinBounds,
      updatePosition,
      postProcessCallback: () => this.callPostProcessPopup(params.additionalParams, type, ePopup, eventSource, null)
    });
  }
  positionPopupForMenu(params) {
    const { eventSource, ePopup, event } = params;
    const sourceRect = eventSource.getBoundingClientRect();
    const parentRect = this.getParentRect();
    this.setAlignedTo(eventSource, ePopup);
    let minWidthSet = false;
    const updatePosition = () => {
      const relativeRect = toRelativeRect(sourceRect, parentRect);
      const y = this.keepXYWithinBounds(ePopup, relativeRect.top, 0 /* Vertical */);
      const minWidth = ePopup.clientWidth > 0 ? ePopup.clientWidth : 200;
      if (!minWidthSet) {
        ePopup.style.minWidth = `${minWidth}px`;
        minWidthSet = true;
      }
      const widthOfParent = parentRect.right - parentRect.left;
      const maxX = widthOfParent - minWidth;
      const targetSize = { width: minWidth, height: ePopup.offsetHeight };
      const rightX = computeAlignedPosition(relativeRect, targetSize, "tl-tr").x - 2;
      const leftX = computeAlignedPosition(relativeRect, targetSize, "tr-tl").x;
      let x;
      if (this.gos.get("enableRtl")) {
        x = leftX;
        if (x < 0) {
          x = rightX;
          this.setAlignedStyles(ePopup, "left");
        }
        if (x > maxX) {
          x = 0;
          this.setAlignedStyles(ePopup, "right");
        }
      } else {
        x = rightX;
        if (x > maxX) {
          x = leftX;
          this.setAlignedStyles(ePopup, "right");
        }
        if (x < 0) {
          x = 0;
          this.setAlignedStyles(ePopup, "left");
        }
      }
      return { x, y };
    };
    this.positionPopup({
      ePopup,
      keepWithinBounds: true,
      updatePosition,
      postProcessCallback: () => this.callPostProcessPopup(
        params.additionalParams,
        "subMenu",
        ePopup,
        eventSource,
        event instanceof KeyboardEvent ? void 0 : event
      )
    });
  }
  shouldRenderUnderOrAbove(ePopup, targetCompRect, parentRect, nudgeY) {
    const popupParent = this.getPopupParent();
    const { documentElement, body } = popupParent.ownerDocument;
    const isBody = popupParent === body;
    const bottom = isBody ? documentElement.clientHeight : parentRect.bottom;
    const top = isBody ? 0 : parentRect.top;
    const spaceAvailableUnder = bottom - targetCompRect.bottom;
    const spaceAvailableAbove = targetCompRect.top - top;
    const spaceRequired = ePopup.offsetHeight + nudgeY;
    if (spaceAvailableUnder > spaceRequired) {
      return "under";
    }
    if (spaceAvailableAbove > spaceRequired || spaceAvailableAbove > spaceAvailableUnder) {
      return "above";
    }
    return "under";
  }
  setAlignedStyles(ePopup, positioned) {
    const popupIdx = this.getPopupIndex(ePopup);
    if (popupIdx === -1) {
      return;
    }
    const popup = this.popupList[popupIdx];
    const { alignedToElement } = popup;
    if (!alignedToElement) {
      return;
    }
    const positions = ["right", "left", "over", "above", "under"];
    for (const position of positions) {
      alignedToElement.classList.remove(`ag-has-popup-positioned-${position}`);
      ePopup.classList.remove(`ag-popup-positioned-${position}`);
    }
    if (!positioned) {
      return;
    }
    alignedToElement.classList.add(`ag-has-popup-positioned-${positioned}`);
    ePopup.classList.add(`ag-popup-positioned-${positioned}`);
  }
  setAlignedTo(eventSource, ePopup) {
    const popupIdx = this.getPopupIndex(ePopup);
    if (popupIdx !== -1) {
      const popup = this.popupList[popupIdx];
      popup.alignedToElement = eventSource;
    }
  }
  positionPopup(params) {
    const { ePopup, keepWithinBounds, nudgeX, nudgeY, skipObserver, updatePosition } = params;
    const lastSize = { width: 0, height: 0 };
    const updatePopupPosition = (fromResizeObserver = false) => {
      if (fromResizeObserver && !ePopup.isConnected) {
        return;
      }
      if (fromResizeObserver && ePopup.clientWidth === lastSize.width && ePopup.clientHeight === lastSize.height) {
        return;
      }
      let { x, y } = updatePosition();
      if (!skipObserver) {
        lastSize.width = ePopup.clientWidth;
        lastSize.height = ePopup.clientHeight;
      }
      if (nudgeX) {
        x += nudgeX;
      }
      if (nudgeY) {
        y += nudgeY;
      }
      if (keepWithinBounds) {
        x = this.keepXYWithinBounds(ePopup, x, 1 /* Horizontal */);
        y = this.keepXYWithinBounds(ePopup, y, 0 /* Vertical */);
      }
      ePopup.style.left = `${x}px`;
      ePopup.style.top = `${y}px`;
      if (params.postProcessCallback) {
        params.postProcessCallback();
      }
    };
    updatePopupPosition();
    if (!skipObserver) {
      const resizeObserverDestroyFunc = _observeResize(this.beans, ePopup, () => updatePopupPosition(true));
      setTimeout(() => resizeObserverDestroyFunc(), WAIT_FOR_POPUP_CONTENT_RESIZE);
    }
  }
  getParentRect() {
    const eDocument = _getDocument(this.beans);
    let popupParent = this.getPopupParent();
    if (popupParent === eDocument.body) {
      popupParent = eDocument.documentElement;
    } else if (getComputedStyle(popupParent).position === "static") {
      popupParent = popupParent.offsetParent;
    }
    return _getElementRectWithOffset(popupParent);
  }
  keepXYWithinBounds(ePopup, position, direction) {
    const isVertical = direction === 0 /* Vertical */;
    const sizeProperty = isVertical ? "clientHeight" : "clientWidth";
    const anchorProperty = isVertical ? "top" : "left";
    const offsetProperty = isVertical ? "height" : "width";
    const scrollPositionProperty = isVertical ? "scrollTop" : "scrollLeft";
    const eDocument = _getDocument(this.beans);
    const docElement = eDocument.documentElement;
    const popupParent = this.getPopupParent();
    const popupRect = ePopup.getBoundingClientRect();
    const parentRect = popupParent.getBoundingClientRect();
    const documentRect = eDocument.documentElement.getBoundingClientRect();
    const isBody = popupParent === eDocument.body;
    const offsetSize = Math.ceil(popupRect[offsetProperty]);
    const getSize = isVertical ? _getAbsoluteHeight : _getAbsoluteWidth;
    let sizeOfParent = isBody ? getSize(docElement) + docElement[scrollPositionProperty] : popupParent[sizeProperty];
    if (isBody) {
      sizeOfParent -= Math.abs(documentRect[anchorProperty] - parentRect[anchorProperty]);
    }
    const max = sizeOfParent - offsetSize;
    return Math.min(Math.max(position, 0), Math.max(max, 0));
  }
  addPopup(params) {
    const { eChild, ariaLabel, ariaOwns, alwaysOnTop, positionCallback, anchorToElement, withoutTooltipSources } = params;
    const pos = this.getPopupIndex(eChild);
    if (pos !== -1) {
      const popup = this.popupList[pos];
      return { hideFunc: popup.hideFunc };
    }
    this.initialisePopupPosition(eChild);
    eChild.classList.add("ag-popup-child");
    if (!eChild.hasAttribute("role")) {
      _setAriaRole(eChild, "dialog");
    }
    if (ariaLabel) {
      _setAriaLabel(eChild, ariaLabel);
    } else if (ariaOwns) {
      eChild.id || (eChild.id = `popup-component-${instanceIdSeq}`);
      _setAriaOwns(ariaOwns, eChild.id);
    }
    const wrapperEl = _createAgElement({ tag: "div", cls: "ag-popup" });
    this.beans.environment.setInstanceDomData(wrapperEl);
    wrapperEl.appendChild(eChild);
    const disconnect = _initStyledRoot(
      this.beans.environment,
      this.getPopupParent(),
      wrapperEl,
      withoutTooltipSources
    );
    if (alwaysOnTop) {
      this.setAlwaysOnTop(eChild, true);
    } else {
      this.bringPopupToFront(eChild);
    }
    const removeListeners = this.addEventListenersToPopup({ ...params, wrapperEl, disconnect });
    if (positionCallback) {
      positionCallback();
    }
    this.addPopupToPopupList(eChild, removeListeners, anchorToElement);
    return {
      hideFunc: removeListeners
    };
  }
  initialisePopupPosition(element) {
    const ePopupParent = this.getPopupParent();
    const ePopupParentRect = ePopupParent.getBoundingClientRect();
    if (!_exists(element.style.top)) {
      element.style.top = `${ePopupParentRect.top * -1}px`;
    }
    if (!_exists(element.style.left)) {
      element.style.left = `${ePopupParentRect.left * -1}px`;
    }
  }
  addEventListenersToPopup(params) {
    const beans = this.beans;
    const eDocument = _getDocument(beans);
    const { wrapperEl, eChild: popupEl, closedCallback, afterGuiAttached, closeOnEsc, modal, ariaOwns } = params;
    let popupHidden = false;
    const hidePopupOnKeyboardEvent = (event) => {
      if (!wrapperEl.contains(_getActiveDomElement(beans))) {
        return;
      }
      const key = event.key;
      if (key === KeyCode.ESCAPE && !this.isStopPropagation(event)) {
        removeListeners({ keyboardEvent: event });
      }
    };
    const hidePopupOnMouseEvent = (event) => removeListeners({ mouseEvent: event });
    const hidePopupOnTouchEvent = (event) => removeListeners({ touchEvent: event });
    const removeListeners = (popupParams = {}) => {
      if (popupHidden) {
        return;
      }
      const eventSourceToIgnore = typeof params.eventSourceToIgnore === "function" ? params.eventSourceToIgnore() : params.eventSourceToIgnore;
      const { mouseEvent, touchEvent, keyboardEvent, forceHide } = popupParams;
      const pointerEvent = mouseEvent ?? touchEvent;
      const isSourceDismissalEvent = mouseEvent?.type === "mousedown" && mouseEvent.button === 0 || touchEvent?.type === "touchstart";
      if (!forceHide && // we don't hide popup if the event was on the child, or any
      // children of this child
      (this.isEventFromCurrentPopup({ mouseEvent, touchEvent }, popupEl) || !!eventSourceToIgnore && isSourceDismissalEvent && !!pointerEvent && _isElementInEventPath(eventSourceToIgnore, pointerEvent))) {
        return;
      }
      popupHidden = true;
      params.disconnect();
      eDocument.removeEventListener("keydown", hidePopupOnKeyboardEvent);
      eDocument.removeEventListener("mousedown", hidePopupOnMouseEvent);
      eDocument.removeEventListener("touchstart", hidePopupOnTouchEvent);
      eDocument.removeEventListener("contextmenu", hidePopupOnMouseEvent);
      this.eventSvc.removeListener("dragStarted", hidePopupOnMouseEvent);
      if (closedCallback) {
        closedCallback(mouseEvent || touchEvent || keyboardEvent);
      }
      this.removePopupFromPopupList(popupEl, ariaOwns);
    };
    if (afterGuiAttached) {
      afterGuiAttached({ hidePopup: removeListeners });
    }
    window.setTimeout(() => {
      if (popupHidden) {
        return;
      }
      if (closeOnEsc) {
        eDocument.addEventListener("keydown", hidePopupOnKeyboardEvent);
      }
      if (modal) {
        eDocument.addEventListener("mousedown", hidePopupOnMouseEvent);
        this.eventSvc.addListener("dragStarted", hidePopupOnMouseEvent);
        eDocument.addEventListener("touchstart", hidePopupOnTouchEvent);
        eDocument.addEventListener("contextmenu", hidePopupOnMouseEvent);
      }
    }, 0);
    return removeListeners;
  }
  addPopupToPopupList(element, removeListeners, anchorToElement) {
    this.popupList.push({
      element,
      hideFunc: removeListeners,
      instanceId: instanceIdSeq,
      isAnchored: !!anchorToElement
    });
    if (anchorToElement) {
      this.setPopupPositionRelatedToElement(element, anchorToElement);
    }
    instanceIdSeq = instanceIdSeq + 1;
  }
  getPopupIndex(el) {
    return this.popupList.findIndex((p) => p.element === el);
  }
  setPopupPositionRelatedToElement(popupEl, relativeElement) {
    const popupIndex = this.getPopupIndex(popupEl);
    if (popupIndex === -1) {
      return;
    }
    const popup = this.popupList[popupIndex];
    if (popup.stopAnchoringPromise) {
      popup.stopAnchoringPromise.then((destroyFunc) => destroyFunc?.());
    }
    popup.stopAnchoringPromise = void 0;
    popup.isAnchored = false;
    if (!relativeElement) {
      return;
    }
    const destroyPositionTracker = this.keepPopupPositionedRelativeTo({
      element: relativeElement,
      ePopup: popupEl,
      hidePopup: popup.hideFunc
    });
    popup.stopAnchoringPromise = destroyPositionTracker;
    popup.isAnchored = true;
    return destroyPositionTracker;
  }
  removePopupFromPopupList(element, ariaOwns) {
    this.setAlignedStyles(element, null);
    this.setPopupPositionRelatedToElement(element, null);
    if (ariaOwns) {
      _setAriaOwns(ariaOwns, null);
    }
    this.popupList = this.popupList.filter((p) => p.element !== element);
  }
  keepPopupPositionedRelativeTo(params) {
    const eParent = this.getPopupParent();
    const parentRect = eParent.getBoundingClientRect();
    const { element, ePopup } = params;
    const getElement = typeof element === "function" ? element : () => element;
    const sourceRect = getElement().getBoundingClientRect();
    const extractFromPixelValue = (pxSize) => Number.parseInt(pxSize.substring(0, pxSize.length - 1), 10);
    const createPosition = (prop, direction) => {
      const initialDiff = parentRect[prop] - sourceRect[prop];
      const initial = extractFromPixelValue(ePopup.style[prop]);
      return {
        initialDiff,
        lastDiff: initialDiff,
        initial,
        last: initial,
        direction
      };
    };
    const topPosition = createPosition("top", 0 /* Vertical */);
    const leftPosition = createPosition("left", 1 /* Horizontal */);
    const fwOverrides = this.beans.frameworkOverrides;
    return new AgPromise((resolve) => {
      fwOverrides.wrapIncoming(() => {
        _wrapInterval(() => {
          const pRect = eParent.getBoundingClientRect();
          const sRect = getElement().getBoundingClientRect();
          const elementNotInDom = sRect.top == 0 && sRect.left == 0 && sRect.height == 0 && sRect.width == 0;
          if (elementNotInDom) {
            params.hidePopup();
            return;
          }
          const calculateNewPosition = (position, prop) => {
            const current = extractFromPixelValue(ePopup.style[prop]);
            if (position.last !== current) {
              position.initial = current;
              position.last = current;
            }
            const currentDiff = pRect[prop] - sRect[prop];
            if (currentDiff != position.lastDiff) {
              const newValue = this.keepXYWithinBounds(
                ePopup,
                position.initial + position.initialDiff - currentDiff,
                position.direction
              );
              ePopup.style[prop] = `${newValue}px`;
              position.last = newValue;
            }
            position.lastDiff = currentDiff;
          };
          calculateNewPosition(topPosition, "top");
          calculateNewPosition(leftPosition, "left");
        }, 200).then((intervalId) => {
          const result = () => {
            if (intervalId != null) {
              window.clearInterval(intervalId);
            }
          };
          resolve(result);
        });
      }, "popupPositioning");
    });
  }
  isEventFromCurrentPopup(params, target) {
    const { mouseEvent, touchEvent } = params;
    const event = mouseEvent ? mouseEvent : touchEvent;
    if (!event) {
      return false;
    }
    const indexOfThisChild = this.getPopupIndex(target);
    if (indexOfThisChild === -1) {
      return false;
    }
    for (let i = indexOfThisChild; i < this.popupList.length; i++) {
      const popup = this.popupList[i];
      if (_isElementInEventPath(popup.element, event)) {
        return true;
      }
    }
    return this.isElementWithinCustomPopup(_getEventPath(event)[0]);
  }
  isElementWithinCustomPopup(el) {
    const eDocument = _getDocument(this.beans);
    const eRootDiv = this.beans.eRootDiv;
    const rootNode = _getRootNode(this.beans);
    const eGridHost = rootNode instanceof ShadowRoot ? rootNode.host : eRootDiv;
    let current = el;
    while (current && current !== eDocument.body) {
      if (current.classList.contains("ag-custom-component-popup") && !current.contains(eRootDiv) && !current.contains(eGridHost)) {
        return true;
      }
      const parentElement = current.parentElement;
      const parentNode = current.parentNode;
      if (parentElement) {
        current = parentElement;
      } else if (parentNode instanceof ShadowRoot) {
        current = parentNode.host;
      } else {
        return true;
      }
    }
    return false;
  }
  getWrapper(ePopup) {
    while (!ePopup.classList.contains("ag-popup") && ePopup.parentElement) {
      ePopup = ePopup.parentElement;
    }
    return ePopup.classList.contains("ag-popup") ? ePopup : null;
  }
  getPopupRoot(ePopup) {
    const parent = this.getPopupParent();
    let popupRoot = ePopup;
    while (popupRoot.parentElement && popupRoot.parentElement !== parent) {
      popupRoot = popupRoot.parentElement;
    }
    return popupRoot;
  }
  setAlwaysOnTop(ePopup, alwaysOnTop) {
    const eWrapper = this.getWrapper(ePopup);
    if (!eWrapper) {
      return;
    }
    eWrapper.classList.toggle("ag-always-on-top", !!alwaysOnTop);
    if (alwaysOnTop) {
      this.bringPopupToFront(eWrapper);
    }
  }
  /** @returns true if moved */
  bringPopupToFront(ePopup) {
    const parent = this.getPopupParent();
    const popupList = Array.prototype.slice.call(parent.querySelectorAll(".ag-popup"));
    const popupLen = popupList.length;
    const eWrapper = this.getWrapper(ePopup);
    if (!eWrapper || popupLen <= 1 || !parent.contains(ePopup)) {
      return;
    }
    const standardPopupList = [];
    const alwaysOnTopList = [];
    for (const popup of popupList) {
      if (popup === eWrapper) {
        continue;
      }
      if (popup.classList.contains("ag-always-on-top")) {
        alwaysOnTopList.push(popup);
      } else {
        standardPopupList.push(popup);
      }
    }
    const innerElsScrollMap = [];
    const onTopLength = alwaysOnTopList.length;
    const isPopupAlwaysOnTop = eWrapper.classList.contains("ag-always-on-top");
    const shouldBeLast = isPopupAlwaysOnTop || !onTopLength;
    const targetList = shouldBeLast ? [...standardPopupList, ...alwaysOnTopList, eWrapper] : [...standardPopupList, eWrapper, ...alwaysOnTopList];
    for (let i = 0; i <= popupLen; i++) {
      const currentPopup = targetList[i];
      if (popupList[i] === targetList[i] || currentPopup === eWrapper) {
        continue;
      }
      const innerEls = currentPopup.querySelectorAll("div");
      for (const el of innerEls) {
        if (el.scrollTop !== 0) {
          innerElsScrollMap.push([el, el.scrollTop]);
        }
      }
      if (i === 0) {
        parent.prepend(this.getPopupRoot(currentPopup));
      } else {
        this.getPopupRoot(targetList[i - 1]).after(this.getPopupRoot(currentPopup));
      }
    }
    while (innerElsScrollMap.length) {
      const currentEl = innerElsScrollMap.pop();
      currentEl[0].scrollTop = currentEl[1];
    }
  }
};

// packages/ag-stack/src/popup/tooltipPositionUtils.ts
var ALIGNMENTS = {
  top: "bc-tc",
  "top-start": "bl-tl",
  "top-end": "br-tr",
  bottom: "tc-bc",
  "bottom-start": "tl-bl",
  "bottom-end": "tr-br",
  left: "r-l",
  "left-start": "tr-tl",
  "left-end": "br-bl",
  right: "l-r",
  "right-start": "tl-tr",
  "right-end": "bl-br"
};
var OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };
function getTooltipPositions() {
  return Object.keys(ALIGNMENTS);
}
function isTooltipPosition(value) {
  return typeof value === "string" && _hasOwn(ALIGNMENTS, value);
}
function findTooltipPosition(reference, size, bounds, options) {
  const { position, offset, enableRtl, arrowPadding } = options;
  const [side, align] = position.split("-");
  const vertical = side === "top" || side === "bottom";
  const verticalOffset = normaliseOffset(typeof offset === "object" && offset ? offset.vertical : offset);
  const horizontalOffset = normaliseOffset(typeof offset === "object" && offset ? offset.horizontal : offset);
  const gap = vertical ? verticalOffset : horizontalOffset;
  const crossOffset = vertical ? horizontalOffset : verticalOffset;
  const fromEnd = align === "end" !== (vertical && enableRtl);
  const inset = align ? crossOffset * (fromEnd ? -1 : 1) : 0;
  const alignedReference = vertical ? { ...reference, left: reference.left + inset, right: reference.right + inset } : { ...reference, top: reference.top + inset, bottom: reference.bottom + inset };
  const opposite = align ? `${OPPOSITE[side]}-${align}` : OPPOSITE[side];
  const placements = getEffectivePlacements([ALIGNMENTS[position], ALIGNMENTS[opposite]], enableRtl && vertical);
  const preferredSize = typeof size === "function" ? size(position) : size;
  let oppositeSize = preferredSize;
  const result = findBestPlacement(
    alignedReference,
    (alignment) => {
      if (alignment === placements[0]) {
        return preferredSize;
      }
      oppositeSize = typeof size === "function" ? size(opposite) : size;
      return oppositeSize;
    },
    bounds,
    placements,
    { gap, fallback: "leastOverflow" }
  );
  const preferred = result.alignment === placements[0];
  const resolvedSize = preferred ? preferredSize : oppositeSize;
  const start = vertical ? reference.left : reference.top;
  const end = vertical ? reference.right : reference.bottom;
  let point = (start + end) / 2;
  if (align) {
    const arrowInset = Math.min(15 + crossOffset, (end - start) / 2);
    point = fromEnd ? end - arrowInset : start + arrowInset;
  }
  const length = vertical ? resolvedSize.width : resolvedSize.height;
  const padding = Math.min(arrowPadding, length / 2);
  return {
    x: result.x,
    y: result.y,
    position: preferred ? position : opposite,
    arrowOffset: Math.max(padding, Math.min(point - (vertical ? result.x : result.y), length - padding))
  };
}
function findTooltipSidePlacement(reference, group, boundsWidth, options) {
  const { position, offset, placement, measureWidth } = options;
  const gap = normaliseOffset(typeof offset === "object" && offset ? offset.horizontal : offset);
  const maxWidth = Math.min(placement.maxWidth, boundsWidth);
  for (const side of [position, OPPOSITE[position]]) {
    const space = Math.floor((side === "right" ? boundsWidth - reference.right : reference.left) - gap);
    const width = Math.min(maxWidth, space);
    if (width > 0 && (width >= placement.minWidth || measureWidth(maxWidth, side) <= width) && measureWidth(width, side) <= space) {
      return { position: side, reference, maxWidth: width };
    }
  }
  const above = reference.top - group.top <= group.bottom - reference.bottom;
  return {
    position: above ? "top-start" : "bottom-start",
    // Clear the whole group vertically, but keep the arrow on the source.
    reference: { left: reference.left, right: reference.right, top: group.top, bottom: group.bottom },
    maxWidth
  };
}
function normaliseOffset(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 6;
}

// packages/ag-stack/src/rendering/agPositionableFeature.ts
var RESIZE_CONTAINER_STYLE = "ag-resizer-wrapper";
var makeDiv = (dataRefPrefix, classSuffix) => ({
  tag: "div",
  ref: `${dataRefPrefix}Resizer`,
  cls: `ag-resizer ag-resizer-${classSuffix}`
});
var RESIZE_TEMPLATE = {
  tag: "div",
  cls: RESIZE_CONTAINER_STYLE,
  children: [
    makeDiv("eTopLeft", "topLeft"),
    makeDiv("eTop", "top"),
    makeDiv("eTopRight", "topRight"),
    makeDiv("eRight", "right"),
    makeDiv("eBottomRight", "bottomRight"),
    makeDiv("eBottom", "bottom"),
    makeDiv("eBottomLeft", "bottomLeft"),
    makeDiv("eLeft", "left")
  ]
};
var AgPositionableFeature = class extends AgAbstractBean {
  constructor(element, config) {
    super();
    this.element = element;
    this.dragStartPosition = {
      x: 0,
      y: 0
    };
    this.position = {
      x: 0,
      y: 0
    };
    this.lastSize = {
      width: -1,
      height: -1
    };
    this.positioned = false;
    this.resizersAdded = false;
    this.resizeListeners = [];
    this.boundaryEl = null;
    this.isResizing = false;
    this.isMoving = false;
    this.resizable = {};
    this.movable = false;
    this.currentResizer = null;
    this.config = { popup: false, ...config };
  }
  wireBeans(beans) {
    this.popupSvc = beans.popupSvc;
    this.dragSvc = beans.dragSvc;
  }
  center(postProcessCallback) {
    const { clientHeight, clientWidth } = this.offsetParent;
    const x = clientWidth / 2 - this.getWidth() / 2;
    const y = clientHeight / 2 - this.getHeight() / 2;
    this.offsetElement(x, y, postProcessCallback);
  }
  initialisePosition(postProcessCallback) {
    if (this.positioned) {
      return;
    }
    const { centered, forcePopupParentAsOffsetParent, minWidth, width, minHeight, height, x, y } = this.config;
    if (!this.offsetParent) {
      this.setOffsetParent();
    }
    let computedMinHeight = 0;
    let computedMinWidth = 0;
    const isElementVisible = _isVisible(this.element);
    if (isElementVisible) {
      const boundaryEl = this.findBoundaryElement();
      const cssMinWidth = Number.parseInt(window.getComputedStyle(boundaryEl).minWidth, 10) || 0;
      const paddingWidth = boundaryEl.offsetWidth - this.element.offsetWidth;
      computedMinWidth = cssMinWidth - paddingWidth;
      computedMinHeight = this.getCssMinHeight(boundaryEl);
    }
    this.minHeight = minHeight || computedMinHeight;
    this.minWidth = minWidth || computedMinWidth;
    if (width) {
      this.setWidth(width);
    }
    if (height) {
      this.setHeight(height);
    }
    if (!width || !height) {
      this.refreshSize();
    }
    if (centered) {
      this.center(postProcessCallback);
    } else if (x || y) {
      this.offsetElement(x, y, postProcessCallback);
    } else if (isElementVisible && forcePopupParentAsOffsetParent) {
      let boundaryEl = this.boundaryEl;
      let initialisedDuringPositioning = true;
      if (!boundaryEl) {
        boundaryEl = this.findBoundaryElement();
        initialisedDuringPositioning = false;
      }
      if (boundaryEl) {
        const top = Number.parseFloat(boundaryEl.style.top);
        const left = Number.parseFloat(boundaryEl.style.left);
        if (initialisedDuringPositioning) {
          this.offsetElement(Number.isNaN(left) ? 0 : left, Number.isNaN(top) ? 0 : top, postProcessCallback);
        } else {
          this.setPosition(left, top);
        }
      }
    }
    this.positioned = !!this.offsetParent;
  }
  isPositioned() {
    return this.positioned;
  }
  getPosition() {
    return this.position;
  }
  setMovable(movable, moveElement) {
    if (!this.config.popup || movable === this.movable) {
      return;
    }
    this.movable = movable;
    const params = this.moveElementDragListener || {
      eElement: moveElement,
      onDragStart: this.onMoveStart.bind(this),
      onDragging: this.onMove.bind(this),
      onDragStop: this.onMoveEnd.bind(this)
    };
    if (movable) {
      this.dragSvc?.addDragSource(params);
      this.moveElementDragListener = params;
    } else {
      this.dragSvc?.removeDragSource(params);
      this.moveElementDragListener = void 0;
    }
  }
  setResizable(resizable) {
    this.clearResizeListeners();
    if (resizable) {
      this.addResizers();
    } else {
      this.removeResizers();
    }
    if (typeof resizable === "boolean") {
      if (resizable === false) {
        return;
      }
      resizable = {
        topLeft: resizable,
        top: resizable,
        topRight: resizable,
        right: resizable,
        bottomRight: resizable,
        bottom: resizable,
        bottomLeft: resizable,
        left: resizable
      };
    }
    for (const side of Object.keys(resizable)) {
      const isSideResizable = !!resizable[side];
      const resizerEl = this.getResizerElement(side);
      const params = {
        dragStartPixels: 0,
        eElement: resizerEl,
        onDragStart: (e) => this.onResizeStart(e, side),
        onDragging: this.onResize.bind(this),
        onDragStop: (e) => this.onResizeEnd(e, side)
      };
      if (isSideResizable || !this.isAlive() && !isSideResizable) {
        if (isSideResizable) {
          this.dragSvc?.addDragSource(params);
          this.resizeListeners.push(params);
          resizerEl.style.pointerEvents = "all";
        } else {
          resizerEl.style.pointerEvents = "none";
        }
        this.resizable[side] = isSideResizable;
      }
    }
  }
  removeSizeFromEl() {
    this.element.style.removeProperty("height");
    this.element.style.removeProperty("width");
    this.element.style.removeProperty("flex");
  }
  restoreLastSize() {
    this.element.style.flex = "0 0 auto";
    const { height, width } = this.lastSize;
    if (width !== -1) {
      this.element.style.width = `${width}px`;
    }
    if (height !== -1) {
      this.element.style.height = `${height}px`;
    }
  }
  /**
   * Grows the height a resize left on the element to fit content that has since outgrown it, such as a drop zone's
   * hint returning. An explicit height caps a flex item's automatic minimum height, so CSS alone cannot fit it.
   */
  growHeightToFitContent() {
    const element = this.element;
    if (!element.style.height || !element.offsetParent) {
      return;
    }
    const contentHeight = getContentHeight(element);
    if (contentHeight > element.offsetHeight) {
      element.style.height = `${contentHeight}px`;
      this.lastSize.height = contentHeight;
    }
  }
  getHeight() {
    return this.element.offsetHeight;
  }
  setHeight(height) {
    const { popup } = this.config;
    const eGui = this.element;
    let isPercent = false;
    if (typeof height === "string" && height.includes("%")) {
      _setFixedHeight(eGui, height);
      height = _getAbsoluteHeight(eGui);
      isPercent = true;
    } else {
      height = Math.max(this.minHeight, height);
      if (this.positioned) {
        const availableHeight = this.getAvailableHeight();
        if (availableHeight && height > availableHeight) {
          height = availableHeight;
        }
      }
    }
    if (eGui.style.height !== "" && this.getHeight() === height) {
      return;
    }
    if (isPercent) {
      eGui.style.maxHeight = "unset";
      eGui.style.minHeight = "unset";
    } else if (popup) {
      _setFixedHeight(eGui, height);
    } else {
      eGui.style.height = `${height}px`;
      eGui.style.flex = "0 0 auto";
      this.lastSize.height = typeof height === "number" ? height : Number.parseFloat(height);
    }
  }
  getAvailableHeight() {
    const { popup, forcePopupParentAsOffsetParent } = this.config;
    if (!this.positioned) {
      this.initialisePosition();
    }
    const { clientHeight } = this.offsetParent;
    if (!clientHeight) {
      return null;
    }
    const elRect = this.element.getBoundingClientRect();
    const offsetParentRect = this.offsetParent.getBoundingClientRect();
    const yPosition = popup ? this.position.y : elRect.top;
    const parentTop = popup ? 0 : offsetParentRect.top;
    let additionalHeight = 0;
    if (forcePopupParentAsOffsetParent) {
      const parentEl = this.element.parentElement;
      if (parentEl) {
        const { bottom } = parentEl.getBoundingClientRect();
        additionalHeight = bottom - elRect.bottom;
      }
    }
    const availableHeight = clientHeight + parentTop - yPosition - additionalHeight;
    return availableHeight;
  }
  /** The element's x position relative to its offset parent. */
  getXPosition() {
    if (this.config.popup) {
      return this.position.x;
    }
    return this.element.getBoundingClientRect().left - this.offsetParent.getBoundingClientRect().left;
  }
  getWidth() {
    return this.element.offsetWidth;
  }
  setWidth(width) {
    const eGui = this.element;
    let isPercent = false;
    if (typeof width === "string" && width.includes("%")) {
      _setFixedWidth(eGui, width);
      width = _getAbsoluteWidth(eGui);
      isPercent = true;
    } else if (this.positioned) {
      width = Math.max(this.minWidth, width);
      const { clientWidth } = this.offsetParent;
      const xPosition = this.getXPosition();
      if (clientWidth && width + xPosition > clientWidth) {
        width = clientWidth - xPosition;
      }
    }
    if (this.getWidth() === width) {
      return;
    }
    if (isPercent) {
      eGui.style.maxWidth = "unset";
      eGui.style.minWidth = "unset";
    } else if (this.config.popup) {
      _setFixedWidth(eGui, width);
    } else {
      eGui.style.width = `${width}px`;
      eGui.style.flex = " unset";
      this.lastSize.width = typeof width === "number" ? width : Number.parseFloat(width);
    }
  }
  offsetElement(x = 0, y = 0, postProcessCallback) {
    const { forcePopupParentAsOffsetParent } = this.config;
    const ePopup = forcePopupParentAsOffsetParent ? this.boundaryEl : this.element;
    if (!ePopup) {
      return;
    }
    this.popupSvc?.positionPopup({
      ePopup,
      keepWithinBounds: true,
      skipObserver: this.movable || this.isResizable(),
      updatePosition: () => ({ x, y }),
      postProcessCallback
    });
    this.setPosition(Number.parseFloat(ePopup.style.left), Number.parseFloat(ePopup.style.top));
  }
  constrainSizeToAvailableHeight(constrain) {
    if (!this.config.forcePopupParentAsOffsetParent) {
      return;
    }
    const applyMaxHeightToElement = () => {
      const availableHeight = this.getAvailableHeight();
      this.element.style.setProperty("max-height", `${availableHeight}px`);
    };
    if (constrain && this.popupSvc) {
      this.resizeObserverSubscriber?.();
      this.resizeObserverSubscriber = _observeResize(
        this.beans,
        this.popupSvc?.getPopupParent(),
        applyMaxHeightToElement
      );
    } else {
      this.element.style.removeProperty("max-height");
      if (this.resizeObserverSubscriber) {
        this.resizeObserverSubscriber();
        this.resizeObserverSubscriber = void 0;
      }
    }
  }
  setPosition(x, y) {
    this.position.x = x;
    this.position.y = y;
  }
  updateDragStartPosition(x, y) {
    this.dragStartPosition = { x, y };
  }
  calculateMouseMovement(params) {
    const { e, isLeft, isTop, anywhereWithin, topBuffer } = params;
    const xDiff = e.clientX - this.dragStartPosition.x;
    const yDiff = e.clientY - this.dragStartPosition.y;
    const movementX = this.shouldSkipX(e, !!isLeft, !!anywhereWithin, xDiff) ? 0 : xDiff;
    const movementY = this.shouldSkipY(e, !!isTop, topBuffer, yDiff) ? 0 : yDiff;
    return { movementX, movementY };
  }
  shouldSkipX(e, isLeft, anywhereWithin, diff) {
    const parentRect = this.offsetParent.getBoundingClientRect();
    const boundaryElRect = this.boundaryEl.getBoundingClientRect();
    const xPosition = this.getXPosition();
    let skipX = xPosition <= 0 && parentRect.left >= e.clientX || parentRect.right <= e.clientX && parentRect.right <= boundaryElRect.right;
    if (skipX) {
      return true;
    }
    if (isLeft) {
      skipX = // skip if we are moving to the left and the cursor
      // is positioned to the right of the left side anchor
      diff < 0 && e.clientX > xPosition + parentRect.left || // skip if we are moving to the right and the cursor
      // is positioned to the left of the dialog
      diff > 0 && e.clientX < xPosition + parentRect.left;
    } else if (anywhereWithin) {
      skipX = diff < 0 && e.clientX > boundaryElRect.right || diff > 0 && e.clientX < xPosition + parentRect.left;
    } else {
      skipX = // if the movement is bound to the right side of the dialog
      // we skip if we are moving to the left and the cursor
      // is to the right of the dialog
      diff < 0 && e.clientX > boundaryElRect.right || // or skip if we are moving to the right and the cursor
      // is to the left of the right side anchor
      diff > 0 && e.clientX < boundaryElRect.right;
    }
    return skipX;
  }
  shouldSkipY(e, isTop, topBuffer = 0, diff) {
    const elRect = this.element.getBoundingClientRect();
    const parentRect = this.offsetParent.getBoundingClientRect();
    const boundaryElRect = this.boundaryEl.getBoundingClientRect();
    const yPosition = this.config.popup ? this.position.y : elRect.top;
    let skipY = yPosition <= 0 && parentRect.top >= e.clientY || parentRect.bottom <= e.clientY && parentRect.bottom <= boundaryElRect.bottom;
    if (skipY) {
      return true;
    }
    if (isTop) {
      skipY = // skip if we are moving to towards top and the cursor is
      // below the top anchor + topBuffer
      // note: topBuffer is used when moving the dialog using the title bar
      diff < 0 && e.clientY > yPosition + parentRect.top + topBuffer || // skip if we are moving to the bottom and the cursor is
      // above the top anchor
      diff > 0 && e.clientY < yPosition + parentRect.top;
    } else {
      skipY = // skip if we are moving towards the top and the cursor
      // is below the bottom anchor
      diff < 0 && e.clientY > boundaryElRect.bottom || // skip if we are moving towards the bottom and the cursor
      // is above the bottom anchor
      diff > 0 && e.clientY < boundaryElRect.bottom;
    }
    return skipY;
  }
  createResizeMap() {
    const getElement = (ref) => ({
      element: this.element.querySelector(`[data-ref=${ref}Resizer]`)
    });
    this.resizerMap = {
      topLeft: getElement("eTopLeft"),
      top: getElement("eTop"),
      topRight: getElement("eTopRight"),
      right: getElement("eRight"),
      bottomRight: getElement("eBottomRight"),
      bottom: getElement("eBottom"),
      bottomLeft: getElement("eBottomLeft"),
      left: getElement("eLeft")
    };
  }
  addResizers() {
    if (this.resizersAdded) {
      return;
    }
    const eGui = this.element;
    if (!eGui) {
      return;
    }
    eGui.appendChild(_createAgElement(RESIZE_TEMPLATE));
    this.createResizeMap();
    this.resizersAdded = true;
  }
  removeResizers() {
    this.resizerMap = void 0;
    const resizerEl = this.element.querySelector(`.${RESIZE_CONTAINER_STYLE}`);
    resizerEl?.remove();
    this.resizersAdded = false;
  }
  getResizerElement(side) {
    return this.resizerMap[side].element;
  }
  onResizeStart(e, side) {
    const boundaryEl = this.findBoundaryElement();
    this.boundaryEl = boundaryEl;
    if (!this.positioned) {
      this.initialisePosition();
    }
    this.currentResizer = {
      isTop: !!side.match(/top/i),
      isRight: !!side.match(/right/i),
      isBottom: !!side.match(/bottom/i),
      isLeft: !!side.match(/left/i)
    };
    this.element.classList.add("ag-resizing");
    this.resizerMap[side].element.classList.add("ag-active");
    const { popup, forcePopupParentAsOffsetParent } = this.config;
    if (!popup && !forcePopupParentAsOffsetParent) {
      this.minHeight = this.config.minHeight || this.getCssMinHeight(boundaryEl);
      this.applySizeToSiblings(this.currentResizer.isBottom || this.currentResizer.isTop);
    }
    this.isResizing = true;
    this.updateDragStartPosition(e.clientX, e.clientY);
  }
  getCssMinHeight(boundaryEl) {
    const paddingHeight = boundaryEl.offsetHeight - this.element.offsetHeight;
    return parseMinHeight(boundaryEl, window.getComputedStyle(boundaryEl).minHeight) - paddingHeight;
  }
  getSiblings() {
    const element = this.element;
    const parent = element.parentElement;
    if (!parent) {
      return null;
    }
    return Array.prototype.slice.call(parent.children).filter((el) => !el.classList.contains("ag-hidden"));
  }
  getMinSizeOfSiblings() {
    const siblings = this.getSiblings() || [];
    let height = 0;
    let width = 0;
    for (const currentEl of siblings) {
      const isFlex = !!currentEl.style.flex && currentEl.style.flex !== "0 0 auto";
      if (currentEl === this.element) {
        continue;
      }
      let nextHeight = this.minHeight || 0;
      let nextWidth = this.minWidth || 0;
      if (isFlex) {
        const computedStyle = window.getComputedStyle(currentEl);
        if (computedStyle.minHeight) {
          nextHeight = parseMinHeight(currentEl, computedStyle.minHeight);
        }
        if (computedStyle.minWidth) {
          nextWidth = Number.parseInt(computedStyle.minWidth, 10);
        }
      } else {
        nextHeight = currentEl.offsetHeight;
        nextWidth = currentEl.offsetWidth;
      }
      height += nextHeight;
      width += nextWidth;
    }
    return { height, width };
  }
  applySizeToSiblings(vertical) {
    let containerToFlex = null;
    const siblings = this.getSiblings();
    if (!siblings) {
      return;
    }
    for (let i = 0; i < siblings.length; i++) {
      const el = siblings[i];
      if (el === containerToFlex) {
        continue;
      }
      if (vertical) {
        el.style.height = `${el.offsetHeight}px`;
      } else {
        el.style.width = `${el.offsetWidth}px`;
      }
      el.style.flex = "0 0 auto";
      if (el === this.element) {
        containerToFlex = siblings[i + 1];
      }
    }
    if (containerToFlex) {
      containerToFlex.style.removeProperty("height");
      containerToFlex.style.removeProperty("min-height");
      containerToFlex.style.removeProperty("max-height");
      containerToFlex.style.flex = "1 1 auto";
    }
  }
  isResizable() {
    return Object.values(this.resizable).some(Boolean);
  }
  onResize(e) {
    if (!this.isResizing || !this.currentResizer) {
      return;
    }
    const { popup, forcePopupParentAsOffsetParent } = this.config;
    const { isTop, isRight, isBottom, isLeft } = this.currentResizer;
    const isHorizontal = isRight || isLeft;
    const isVertical = isBottom || isTop;
    const { movementX, movementY } = this.calculateMouseMovement({ e, isLeft, isTop });
    const xPosition = this.position.x;
    const yPosition = this.position.y;
    let offsetLeft = 0;
    let offsetTop = 0;
    if (isHorizontal && movementX) {
      const direction = isLeft ? -1 : 1;
      const oldWidth = this.getWidth();
      const newWidth = oldWidth + movementX * direction;
      let skipWidth = false;
      if (isLeft) {
        offsetLeft = oldWidth - newWidth;
        if (xPosition + offsetLeft <= 0 || newWidth <= this.minWidth) {
          skipWidth = true;
          offsetLeft = 0;
        }
      }
      if (!skipWidth) {
        this.setWidth(newWidth);
      }
    }
    if (isVertical && movementY) {
      const direction = isTop ? -1 : 1;
      const oldHeight = this.getHeight();
      const newHeight = oldHeight + movementY * direction;
      let skipHeight = false;
      if (isTop) {
        offsetTop = oldHeight - newHeight;
        if (yPosition + offsetTop <= 0 || newHeight <= this.minHeight) {
          skipHeight = true;
          offsetTop = 0;
        }
      } else if (
        // do not let the size of all siblings be higher than the parent container
        !this.config.popup && !this.config.forcePopupParentAsOffsetParent && oldHeight < newHeight && this.getMinSizeOfSiblings().height + newHeight > this.element.parentElement.offsetHeight
      ) {
        skipHeight = true;
      }
      if (!skipHeight) {
        this.setHeight(newHeight);
      }
    }
    this.updateDragStartPosition(e.clientX, e.clientY);
    if ((popup || forcePopupParentAsOffsetParent) && offsetLeft || offsetTop) {
      this.offsetElement(xPosition + offsetLeft, yPosition + offsetTop);
    }
  }
  onResizeEnd(e, side) {
    this.isResizing = false;
    this.currentResizer = null;
    this.boundaryEl = null;
    this.element.classList.remove("ag-resizing");
    this.resizerMap[side].element.classList.remove("ag-active");
    this.dispatchLocalEvent({ type: "resize" });
  }
  refreshSize() {
    const eGui = this.element;
    if (this.config.popup) {
      if (!this.config.width) {
        this.setWidth(eGui.offsetWidth);
      }
      if (!this.config.height) {
        this.setHeight(eGui.offsetHeight);
      }
    }
  }
  onMoveStart(e) {
    this.boundaryEl = this.findBoundaryElement();
    if (!this.positioned) {
      this.initialisePosition();
    }
    this.isMoving = true;
    this.element.classList.add("ag-moving");
    this.updateDragStartPosition(e.clientX, e.clientY);
  }
  onMove(e) {
    if (!this.isMoving) {
      return;
    }
    const { x, y } = this.position;
    let topBuffer;
    if (this.config.calculateTopBuffer) {
      topBuffer = this.config.calculateTopBuffer();
    }
    const { movementX, movementY } = this.calculateMouseMovement({
      e,
      isTop: true,
      anywhereWithin: true,
      topBuffer
    });
    this.offsetElement(x + movementX, y + movementY);
    this.updateDragStartPosition(e.clientX, e.clientY);
  }
  onMoveEnd() {
    this.isMoving = false;
    this.boundaryEl = null;
    this.element.classList.remove("ag-moving");
  }
  setOffsetParent() {
    if (this.config.forcePopupParentAsOffsetParent && this.popupSvc) {
      this.offsetParent = this.popupSvc.getPopupParent();
    } else {
      this.offsetParent = this.element.offsetParent;
    }
  }
  findBoundaryElement() {
    let el = this.element;
    while (el) {
      if (window.getComputedStyle(el).position !== "static") {
        return el;
      }
      el = el.parentElement;
    }
    return this.element;
  }
  clearResizeListeners() {
    while (this.resizeListeners.length) {
      const params = this.resizeListeners.pop();
      this.dragSvc?.removeDragSource(params);
    }
  }
  destroy() {
    super.destroy();
    if (this.moveElementDragListener) {
      this.dragSvc?.removeDragSource(this.moveElementDragListener);
    }
    this.constrainSizeToAvailableHeight(false);
    this.clearResizeListeners();
    this.removeResizers();
  }
};
function parseMinHeight(el, minHeight) {
  const px = Number.parseInt(minHeight, 10);
  return Number.isNaN(px) ? getContentHeight(el) : px;
}
function getContentHeight(el) {
  const { flex, height } = el.style;
  el.style.flex = "0 0 auto";
  el.style.height = "auto";
  const contentHeight = el.offsetHeight;
  el.style.flex = flex;
  el.style.height = height;
  return contentHeight;
}

// packages/ag-stack/src/rendering/autoScrollService.ts
var AutoScrollService = class {
  constructor(params) {
    this.tickingInterval = null;
    this.onScrollCallback = null;
    this.scrollContainer = params.scrollContainer;
    this.scrollHorizontally = params.scrollAxis.includes("x");
    this.scrollVertically = params.scrollAxis.includes("y");
    this.scrollByTick = params.scrollByTick ?? 20;
    if (params.onScrollCallback) {
      this.onScrollCallback = params.onScrollCallback;
    }
    if (this.scrollVertically) {
      this.getVerticalPosition = params.getVerticalPosition;
      this.setVerticalPosition = params.setVerticalPosition;
    }
    if (this.scrollHorizontally) {
      this.getHorizontalPosition = params.getHorizontalPosition;
      this.setHorizontalPosition = params.setHorizontalPosition;
    }
    this.shouldSkipVerticalScroll = params.shouldSkipVerticalScroll || (() => false);
    this.shouldSkipHorizontalScroll = params.shouldSkipHorizontalScroll || (() => false);
    this.getTopOffset = params.getTopOffset || (() => 0);
    this.getBottomOffset = params.getBottomOffset || (() => 0);
  }
  /** True while auto-scrolling */
  get scrolling() {
    return this.tickingInterval !== null;
  }
  check(mouseEvent, forceSkipVerticalScroll = false) {
    const skipVerticalScroll = !this.scrollVertically || forceSkipVerticalScroll || this.shouldSkipVerticalScroll();
    const skipHorizontalScroll = !this.scrollHorizontally || this.shouldSkipHorizontalScroll();
    if (skipVerticalScroll && skipHorizontalScroll) {
      return;
    }
    const rect = this.scrollContainer.getBoundingClientRect();
    const scrollTick = this.scrollByTick;
    const topOffset = this.getTopOffset();
    const bottomOffset = this.getBottomOffset();
    this.tickLeft = !skipHorizontalScroll && mouseEvent.clientX < rect.left + scrollTick;
    this.tickRight = !skipHorizontalScroll && mouseEvent.clientX > rect.right - scrollTick;
    this.tickUp = !skipVerticalScroll && mouseEvent.clientY < rect.top + topOffset + scrollTick;
    this.tickDown = !skipVerticalScroll && mouseEvent.clientY > rect.bottom - bottomOffset - scrollTick;
    if (this.tickLeft || this.tickRight || this.tickUp || this.tickDown) {
      this.ensureTickingStarted();
    } else {
      this.ensureCleared();
    }
  }
  ensureTickingStarted() {
    if (this.tickingInterval === null) {
      this.tickingInterval = window.setInterval(this.doTick.bind(this), 100);
      this.tickCount = 0;
    }
  }
  doTick() {
    this.tickCount++;
    const tickAmount = this.tickCount > 20 ? 200 : this.tickCount > 10 ? 80 : 40;
    if (this.scrollVertically) {
      const vScrollPosition = this.getVerticalPosition();
      if (this.tickUp) {
        this.setVerticalPosition(vScrollPosition - tickAmount);
      }
      if (this.tickDown) {
        this.setVerticalPosition(vScrollPosition + tickAmount);
      }
    }
    if (this.scrollHorizontally) {
      const hScrollPosition = this.getHorizontalPosition();
      if (this.tickLeft) {
        this.setHorizontalPosition(hScrollPosition - tickAmount);
      }
      if (this.tickRight) {
        this.setHorizontalPosition(hScrollPosition + tickAmount);
      }
    }
    if (this.onScrollCallback) {
      this.onScrollCallback();
    }
  }
  ensureCleared() {
    if (this.tickingInterval) {
      window.clearInterval(this.tickingInterval);
      this.tickingInterval = null;
    }
  }
};

// packages/ag-stack/src/theming/themeTypes.ts
var _themePartFeatures = [
  "buttonStyle",
  "checkboxStyle",
  "colorScheme",
  "columnDropStyle",
  "iconSet",
  "inputStyle",
  "tabStyle"
];

// packages/ag-stack/src/utils/string.ts
var reUnescapedHtml = /[&<>"']/g;
var HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};
function _toString(toEscape) {
  return toEscape?.toString().toString() ?? null;
}
function _escapeString(toEscape) {
  return _toString(toEscape)?.replace(reUnescapedHtml, (chr) => HTML_ESCAPES[chr]) ?? null;
}
var isLineTerminator = (char) => char === "\n" || char === "\r" || char === "\u2028" || char === "\u2029";
function _splitBracketed(str, stopAtLineBreaks = false) {
  const parts = [];
  const len = str.length;
  let partStart = 0;
  let searchFrom = 0;
  while (searchFrom < len) {
    const open = str.indexOf("[", searchFrom);
    if (open === -1) {
      break;
    }
    let close = open + 1;
    while (close < len && str[close] !== "]" && !(stopAtLineBreaks && isLineTerminator(str[close]))) {
      ++close;
    }
    if (close === len) {
      break;
    }
    if (str[close] === "]") {
      parts.push(str.slice(partStart, open), str.slice(open, close + 1));
      partStart = close + 1;
    }
    searchFrom = close + 1;
  }
  parts.push(str.slice(partStart));
  return parts;
}
function _isStringLargerThan(value, length, trim) {
  if (typeof value !== "string") {
    return false;
  }
  if (trim) {
    value = value.trim();
  }
  return typeof value === "string" && value.length > length;
}
function _isExpressionString(value) {
  return _isStringLargerThan(value, 1) && value.codePointAt(0) === 61;
}
function _camelCaseToHumanText(camelCase) {
  if (!camelCase || camelCase == null) {
    return null;
  }
  const rex = /([a-z])([A-Z])/g;
  const rexCaps = /(?<![A-Z])([A-Z]+)([A-Z])([a-z])/g;
  const words = camelCase.replace(rex, "$1 $2").replace(rexCaps, "$1 $2$3").replace(/\./g, " ").split(" ");
  return words.map((word) => word.substring(0, 1).toUpperCase() + (word.length > 1 ? word.substring(1, word.length) : "")).join(" ");
}

// packages/ag-stack/src/tooltip/agTooltipComponent.ts
var AgTooltipComponent = class extends AgPopupComponent {
  constructor() {
    super({ tag: "div", cls: "ag-tooltip" });
  }
  init(params) {
    const eGui = this.getGui();
    eGui.textContent = _toString(params.value);
    const locationKebabCase = params.location.replace(/([a-z])([A-Z0-9])/g, "$1-$2").toLowerCase();
    eGui.classList.add(`ag-${locationKebabCase}-tooltip`);
  }
};

// packages/ag-stack/src/tooltip/agTooltipFeature.ts
var AgTooltipFeature = class extends AgAbstractBean {
  constructor(ctrl, beans) {
    super();
    this.ctrl = ctrl;
    /** The tooltip set by `setTooltipAndRefresh`, for a ctrl without `getTooltip`. */
    this.tooltip = { value: void 0 };
    this.nativeTitle = null;
    /** The `title` this feature may clear while the source shows it: one it set, or a control's own it restores. */
    this.ownTitle = null;
    this.browserTooltipActive = false;
    this.removeSourceListeners = void 0;
    /** The element this source is registered on while it can own a tooltip. */
    this.registeredElement = void 0;
    this.nextTooltipSource = void 0;
    this.nextFocusSource = void 0;
    this.focused = false;
    this.focusDescription = void 0;
    this.dismissed = false;
    this.refreshing = false;
    this.preWireBeans(beans);
  }
  postConstruct() {
    if (this.ctrl.control) {
      this.nativeTitle = this.ctrl.getGui().getAttribute("title");
      this.ownTitle = this.nativeTitle;
      this.addManagedPropertyListeners(["enableControlTooltips"], () => this.refreshTooltip());
    }
    this.refreshTooltip();
  }
  setupSourceListeners() {
    if (this.removeSourceListeners || !this.ctrl.control && !this.ctrl.getTextElement) {
      return;
    }
    const source = this.ctrl.getGui();
    let observer;
    const removeListeners = this.addManagedListeners(source, {
      mouseenter: () => {
        this.browserTooltipActive = true;
        this.refreshTooltip();
        if (this.ctrl.getTextElement && this.isAlive()) {
          observer ?? (observer = new MutationObserver(() => this.refreshBrowserTooltip()));
          observer.observe(source, { childList: true, characterData: true, subtree: true });
        }
      },
      mouseleave: () => {
        this.browserTooltipActive = false;
        observer?.disconnect();
      }
    });
    this.removeSourceListeners = () => {
      observer?.disconnect();
      for (const remove of removeListeners) {
        remove();
      }
    };
  }
  refreshBrowserTooltip() {
    const tooltip = this.getLatestTooltip();
    if (!this.isAlive()) {
      return;
    }
    const untilHovered = tooltip.requiresTruncation && !this.browserTooltipActive;
    const hidden = untilHovered || (this.ctrl.control || this.ctrl.getTextElement) && this.ctrl.shouldDisplayTooltip?.(tooltip) === false;
    if (!this.isAlive()) {
      return;
    }
    this.setBrowserTooltip(hidden ? "" : tooltip.value, hidden || !!this.ctrl.getTextElement);
  }
  setBrowserTooltip(tooltip, allowEmptyString) {
    const eGui = this.ctrl.getGui();
    const ownTitle = this.ownTitle;
    const title = eGui.getAttribute("title");
    const othersTitle = !!title && title !== ownTitle;
    if (tooltip != null && (tooltip !== "" || allowEmptyString && !othersTitle)) {
      eGui.setAttribute("title", tooltip);
      this.ownTitle = eGui.getAttribute("title");
    } else if (ownTitle != null || title === "") {
      if (!othersTitle) {
        eGui.removeAttribute("title");
      }
      this.ownTitle = null;
    }
  }
  getLatestTooltip() {
    return this.ctrl.getTooltip?.() ?? this.tooltip;
  }
  release() {
    const element = this.registeredElement;
    if (element) {
      this.registeredElement = void 0;
      this.beans.tooltipSvc.unregisterSource(element, this);
    }
  }
  getRegisteredSvc() {
    return this.registeredElement ? this.beans.tooltipSvc : void 0;
  }
  attemptToHideTooltip() {
    this.getRegisteredSvc()?.hideSourceTooltip(this);
  }
  showTooltipOnFocus() {
    this.getRegisteredSvc()?.showTooltipOnFocus(this);
  }
  setTooltipFocused(focused) {
    this.getRegisteredSvc()?.setFocused(this, focused);
  }
  setTooltipAndRefresh(tooltip) {
    this.tooltip = { value: tooltip };
    this.refreshTooltip();
  }
  refreshTooltip(clearWithEmptyString) {
    const tooltipSvc = this.beans.tooltipSvc;
    const browserTooltips = tooltipSvc.browserTooltips;
    if (browserTooltips) {
      this.setupSourceListeners();
    }
    if (this.ctrl.control && !this.gos.get("enableControlTooltips")) {
      this.setBrowserTooltip(this.nativeTitle);
      this.release();
      return;
    }
    if (browserTooltips) {
      this.release();
      this.refreshBrowserTooltip();
      return;
    }
    if (this.registeredElement || this.ownTitle != null) {
      this.setBrowserTooltip(clearWithEmptyString ? "" : null, clearWithEmptyString);
    }
    if (this.registeredElement) {
      tooltipSvc.refreshSourceTooltip(this);
    } else {
      const element = this.ctrl.getGui();
      this.registeredElement = element;
      tooltipSvc.registerSource(element, this);
    }
  }
  destroy() {
    this.removeSourceListeners?.();
    this.setBrowserTooltip(this.ctrl.control ? this.nativeTitle : null);
    this.release();
    super.destroy();
  }
};

// packages/ag-stack/src/popup/tooltipPopupPositioning.ts
function positionPopupForTooltip(popupSvc, params) {
  const { ePopup, enableRtl, sidePlacement } = params;
  const { boundsSize, offset, toReference, sourceRect } = getTooltipGeometry(popupSvc.getPopupParent(), params);
  let { position } = params;
  let reference = toReference(sourceRect);
  let maxWidth = boundsSize.width;
  if (sidePlacement && !params.pointer && (position === "left" || position === "right")) {
    const groupRect = params.getGroupRect();
    ({ position, reference, maxWidth } = findTooltipSidePlacement(
      reference,
      groupRect ? toReference(groupRect) : reference,
      boundsSize.width,
      {
        position,
        offset: params.offset,
        placement: sidePlacement,
        measureWidth: (width, placement) => measureTooltip(ePopup, placement, width).width
      }
    ));
  }
  const metrics = measureTooltip(ePopup, position, maxWidth);
  let candidateMetrics = metrics;
  const size = ePopup.classList.contains("ag-tooltip") ? metrics : (placement) => {
    if (placement === position) {
      return metrics;
    }
    candidateMetrics = measureTooltip(ePopup, placement, maxWidth);
    return candidateMetrics;
  };
  const result = findTooltipPosition(reference, size, boundsSize, {
    position,
    offset: params.offset,
    enableRtl,
    arrowPadding: metrics.arrowPadding
  });
  const positionClass = `ag-tooltip-position-${result.position}`;
  if (positionClass !== candidateMetrics.positionClass) {
    ePopup.classList.replace(candidateMetrics.positionClass, positionClass);
  }
  const resolvedMetrics = result.position === position ? metrics : candidateMetrics;
  const border = result.position.startsWith("top") || result.position.startsWith("bottom") ? resolvedMetrics.borderLeft : resolvedMetrics.borderTop;
  setTooltipStyle(ePopup, "--ag-tooltip-arrow-offset", `${result.arrowOffset - border}px`);
  popupSvc.positionPopup({
    ePopup,
    // The tooltip owns resize observation for its full visible lifetime.
    skipObserver: true,
    updatePosition: () => ({ x: result.x + offset.x, y: result.y + offset.y }),
    postProcessCallback: () => {
      if (!ePopup.classList.contains("ag-tooltip-hiding")) {
        params.postProcessCallback(result.position);
      }
    }
  });
  return { width: resolvedMetrics.width, height: resolvedMetrics.height };
}
function getTooltipSourceRect(eventSource) {
  return getClippedRect(eventSource, eventSource.getBoundingClientRect());
}
function isSourceClipped(source) {
  const rect = source.getBoundingClientRect();
  const win = source.ownerDocument.defaultView;
  let parent = _getParentElementOrShadowHost(source);
  while (parent) {
    const { overflowX, overflowY } = win.getComputedStyle(parent);
    const bounds = parent.getBoundingClientRect();
    if (overflowX && overflowX !== "visible" && (rect.right <= bounds.left || rect.left >= bounds.right) || overflowY && overflowY !== "visible" && (rect.bottom <= bounds.top || rect.top >= bounds.bottom)) {
      return true;
    }
    parent = _getParentElementOrShadowHost(parent);
  }
  return false;
}
function getTooltipContainingBlock(ePopup) {
  const doc = ePopup.ownerDocument;
  const parent = ePopup.offsetParent;
  if (parent === doc.body) {
    const style = doc.defaultView.getComputedStyle(parent);
    const transformed = [
      "transform",
      "translate",
      "rotate",
      "scale",
      "perspective",
      "filter",
      "backdrop-filter"
    ].some((property) => {
      const value = style.getPropertyValue(property);
      return !!value && value !== "none";
    });
    if (style.position === "static" && !transformed && !/layout|paint|strict|content/.test(style.contain) && !/transform|translate|rotate|scale|perspective|filter|contain/.test(style.willChange) && style.contentVisibility !== "auto") {
      return doc.documentElement;
    }
  }
  return parent ?? doc.documentElement;
}
function getTooltipCoordinateSpace(ePopup) {
  const parent = getTooltipContainingBlock(ePopup);
  const rect = parent.getBoundingClientRect();
  const scaleX = parent.offsetWidth ? rect.width / parent.offsetWidth : 1;
  const scaleY = parent.offsetHeight ? rect.height / parent.offsetHeight : 1;
  const zoom = getRelativeZoom(ePopup, parent);
  const documentScroll = parent === parent.ownerDocument.scrollingElement;
  const scrollX = documentScroll ? 0 : parent.scrollLeft;
  const scrollY = documentScroll ? 0 : parent.scrollTop;
  return {
    scaleX: scaleX * zoom,
    scaleY: scaleY * zoom,
    left: rect.left + (parent.clientLeft - scrollX) * scaleX,
    top: rect.top + (parent.clientTop - scrollY) * scaleY
  };
}
function getRelativeZoom(element, ancestor) {
  const effectiveZoom = element.currentCSSZoom;
  if (effectiveZoom != null) {
    return effectiveZoom / ancestor.currentCSSZoom;
  }
  const win = element.ownerDocument.defaultView;
  let zoom = 1;
  let current = element;
  while (current && current !== ancestor) {
    zoom *= Number.parseFloat(win.getComputedStyle(current).zoom) || 1;
    current = _getParentElementOrShadowHost(current);
  }
  return zoom;
}
function getTooltipGeometry(popupParent, { ePopup, pointer, getSourceRect }) {
  const doc = popupParent.ownerDocument;
  const win = doc.defaultView;
  const { scaleX, scaleY, left, top } = getTooltipCoordinateSpace(ePopup);
  const viewport = {
    top: 0,
    left: 0,
    right: doc.documentElement.clientWidth || win.innerWidth,
    bottom: doc.documentElement.clientHeight || win.innerHeight
  };
  let bounds = viewport;
  if (popupParent !== doc.body && popupParent !== doc.documentElement) {
    const rect = getClientRect(popupParent);
    bounds = {
      top: Math.max(0, rect.top),
      left: Math.max(0, rect.left),
      right: Math.min(viewport.right, rect.right),
      bottom: Math.min(viewport.bottom, rect.bottom)
    };
  }
  bounds = getClippedRect(popupParent, bounds);
  const sourceRect = pointer ? { top: pointer.clientY, bottom: pointer.clientY, left: pointer.clientX, right: pointer.clientX } : getSourceRect();
  if (!pointer) {
    sourceRect.left = Math.max(sourceRect.left, viewport.left);
    sourceRect.right = Math.min(sourceRect.right, viewport.right);
    sourceRect.top = Math.max(sourceRect.top, viewport.top);
    sourceRect.bottom = Math.min(sourceRect.bottom, viewport.bottom);
  }
  const toReference = (rect) => {
    const { top: top2, left: left2, right, bottom } = toRelativeRect(rect, bounds);
    return { top: top2 / scaleY, left: left2 / scaleX, right: right / scaleX, bottom: bottom / scaleY };
  };
  return {
    sourceRect,
    toReference,
    boundsSize: {
      width: Math.max(0, bounds.right - bounds.left) / scaleX,
      height: Math.max(0, bounds.bottom - bounds.top) / scaleY
    },
    offset: { x: (bounds.left - left) / scaleX, y: (bounds.top - top) / scaleY }
  };
}
function measureTooltip(ePopup, position, maxWidth) {
  const isDefaultTooltip = ePopup.classList.contains("ag-tooltip");
  if (isDefaultTooltip) {
    setTooltipStyle(ePopup, "--ag-internal-tooltip-max-width", `${maxWidth}px`);
  }
  let positionClass;
  for (const cls of ePopup.classList) {
    if (cls.startsWith("ag-tooltip-position-")) {
      positionClass = cls;
      break;
    }
  }
  if (!positionClass) {
    positionClass = `ag-tooltip-position-${position}`;
    ePopup.classList.add(positionClass);
  } else if (!isDefaultTooltip && positionClass !== `ag-tooltip-position-${position}`) {
    ePopup.classList.replace(positionClass, `ag-tooltip-position-${position}`);
    positionClass = `ag-tooltip-position-${position}`;
  }
  let arrowPadding = 0;
  if (isDefaultTooltip) {
    const win = ePopup.ownerDocument.defaultView;
    const style = win.getComputedStyle(ePopup);
    const arrowStyle = win.getComputedStyle(ePopup, "::after");
    arrowPadding = (Number.parseFloat(style.borderRadius) || 0) + (Number.parseFloat(arrowStyle.width) / Math.SQRT2 || 0);
  }
  return {
    width: ePopup.offsetWidth,
    height: ePopup.offsetHeight,
    borderLeft: ePopup.clientLeft,
    borderTop: ePopup.clientTop,
    arrowPadding,
    positionClass
  };
}
function setTooltipStyle(ePopup, property, value) {
  if (ePopup.style.getPropertyValue(property) !== value) {
    ePopup.style.setProperty(property, value);
  }
}
function getClientRect(element) {
  const rect = element.getBoundingClientRect();
  const scaleX = element.offsetWidth ? rect.width / element.offsetWidth : 1;
  const scaleY = element.offsetHeight ? rect.height / element.offsetHeight : 1;
  const left = rect.left + element.clientLeft * scaleX;
  const top = rect.top + element.clientTop * scaleY;
  return { left, top, right: left + element.clientWidth * scaleX, bottom: top + element.clientHeight * scaleY };
}
function getClippedRect(element, rect) {
  let { top, right, bottom, left } = rect;
  const doc = element.ownerDocument;
  const win = doc.defaultView;
  let parent = _getParentElementOrShadowHost(element);
  while (parent && parent !== doc.scrollingElement) {
    const { overflowX, overflowY } = win.getComputedStyle(parent);
    if (overflowX !== "visible" || overflowY !== "visible") {
      const rect2 = getClientRect(parent);
      if (overflowX && overflowX !== "visible") {
        left = Math.max(left, rect2.left);
        right = Math.min(right, rect2.right);
      }
      if (overflowY && overflowY !== "visible") {
        top = Math.max(top, rect2.top);
        bottom = Math.min(bottom, rect2.bottom);
      }
    }
    parent = _getParentElementOrShadowHost(parent);
  }
  return { top, right, bottom, left };
}

// packages/ag-stack/src/tooltip/agListItemTooltipSource.ts
var AgListItemTooltipSource = class {
  constructor(eGui, eText, value, itemValue) {
    this.eGui = eGui;
    this.eText = eText;
    this.value = value;
    this.itemValue = itemValue;
  }
  getGui() {
    return this.eGui;
  }
  getLocation() {
    return "listItem";
  }
  getTooltip() {
    return this;
  }
  getTooltipParams() {
    return { value: this.itemValue, valueFormatted: this.value };
  }
  /** Only an item whose text cannot be fully displayed shows a tooltip. */
  shouldDisplayTooltip() {
    return _isHorizontalScrollShowing(this.eText);
  }
};

// packages/ag-stack/src/tooltip/agSelectTooltipSource.ts
var AgSelectTooltipSource = class {
  constructor(select, eDisplayField) {
    this.select = select;
    this.eDisplayField = eDisplayField;
  }
  getGui() {
    return this.select.getGui();
  }
  getLocation() {
    return "select";
  }
  /** The value and display value a tooltip callback receives; the tooltip text comes from `setTooltipAndRefresh`. */
  getTooltipParams() {
    const listComponent = this.select.listComponent;
    return { value: listComponent?.getValue(), valueFormatted: listComponent?.getDisplayValue() };
  }
  shouldDisplayTooltip() {
    const eDisplayField = this.eDisplayField;
    return _isHorizontalScrollShowing(eDisplayField) || _isVerticalScrollShowing(eDisplayField);
  }
};

// packages/ag-stack/src/tooltip/tooltipHoverGap.ts
var POINTER_TOLERANCE = 2;
function isPointInTooltipGap(x, y, departure, source, tooltip, vertical) {
  if (source.right <= source.left || source.bottom <= source.top || tooltip.right <= tooltip.left || tooltip.bottom <= tooltip.top) {
    return false;
  }
  let sourceEdge;
  let tooltipEdge;
  if (vertical && tooltip.bottom < source.top) {
    sourceEdge = source.top;
    tooltipEdge = tooltip.bottom;
  } else if (vertical && tooltip.top > source.bottom) {
    sourceEdge = source.bottom;
    tooltipEdge = tooltip.top;
  } else if (!vertical && tooltip.right < source.left) {
    sourceEdge = source.left;
    tooltipEdge = tooltip.right;
  } else if (!vertical && tooltip.left > source.right) {
    sourceEdge = source.right;
    tooltipEdge = tooltip.left;
  } else {
    return false;
  }
  const progress = ((vertical ? departure.y : departure.x) - sourceEdge) / (tooltipEdge - sourceEdge);
  if (progress < 0 || progress > 1) {
    return false;
  }
  const from = departure.fromTooltip ? tooltip : source;
  const cross = vertical ? departure.x : departure.y;
  if (cross < (vertical ? from.left : from.top) - POINTER_TOLERANCE || cross > (vertical ? from.right : from.bottom) + POINTER_TOLERANCE) {
    return false;
  }
  const target = departure.fromTooltip ? source : tooltip;
  const corners = [
    { x: target.left, y: target.top },
    { x: target.right, y: target.top },
    { x: target.right, y: target.bottom },
    { x: target.left, y: target.bottom }
  ];
  const point = { x, y };
  for (let i = 0; i < corners.length; ++i) {
    if (isInTriangle(point, departure, corners[i], corners[(i + 1) % corners.length])) {
      return true;
    }
  }
  return false;
}
function crossProduct(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function isInTriangle(point, a, b, c) {
  if (point.x < Math.min(a.x, b.x, c.x) - POINTER_TOLERANCE || point.x > Math.max(a.x, b.x, c.x) + POINTER_TOLERANCE || point.y < Math.min(a.y, b.y, c.y) - POINTER_TOLERANCE || point.y > Math.max(a.y, b.y, c.y) + POINTER_TOLERANCE) {
    return false;
  }
  const direction = Math.sign(crossProduct(a, b, c));
  if (!direction) {
    return false;
  }
  const corners = [a, b, c];
  for (let i = 0; i < corners.length; ++i) {
    const start = corners[i];
    const end = corners[(i + 1) % corners.length];
    if (direction * crossProduct(start, end, point) < -POINTER_TOLERANCE * Math.hypot(end.x - start.x, end.y - start.y)) {
      return false;
    }
  }
  return true;
}

// packages/ag-stack/src/tooltip/baseTooltipService.ts
var SHOW_SWITCH_TOOLTIP_DIFF = 1e3;
var FADE_OUT_TOOLTIP_TIMEOUT = 1e3;
var TOOLTIP_LEAVE_DELAY = 100;
var SOURCE_EVENTS = ["mouseenter", "mouseleave", "mousemove", "mousedown", "keydown", "click", "focusin", "focusout"];
var tooltipIdSequence = 0;
var BaseTooltipService = class extends AgAbstractBean {
  constructor() {
    super(...arguments);
    this.beanName = "tooltipSvc";
    this.AgSelectTooltipSource = AgSelectTooltipSource;
    this.AgListItemTooltipSource = AgListItemTooltipSource;
    this.key = /* @__PURE__ */ Symbol("agTooltipSource");
    /** Sources whose keyboard focus lands on an element outside them are also found from that element. */
    this.focusKey = /* @__PURE__ */ Symbol("agTooltipFocusSource");
    /** Marks an event with the innermost node it was routed from; per instance, so a nested grid routes its own. */
    this.routedKey = /* @__PURE__ */ Symbol("agTooltipRouted");
    /** Sources under the pointer, outermost first. */
    this.hovered = [];
    this.lastMouseEvent = void 0;
    this.interactionEnabled = false;
    this.tooltipHovered = false;
    this.showDelay = 0;
    this.queuePositionTooltip = _throttleToFrame(
      this,
      () => this.beans,
      () => {
        const shown = this.shown;
        if (shown?.positionQueued) {
          shown.positionQueued = false;
          this.positionTooltip(shown);
        }
      }
    );
    this.tooltipInstanceCount = 0;
    /** Removers of the listeners kept while a tooltip waits or shows, whichever source owns it. */
    this.ownerListeners = [];
    /** `enableBrowserTooltips`, read once as it is initial-only. */
    this.browserTooltips = false;
    this.onShowTimeout = () => this.showTooltip();
    /** Scrolling moves the source under a stationary pointer, so a scroll-deferred show re-checks the landing. */
    this.onScrollResumeTimeout = () => {
      const ctrl = this.owner.ctrl;
      const lastMouseEvent = this.lastMouseEvent;
      if (lastMouseEvent && !_isPointInside(lastMouseEvent, this.getTooltipSourceRect(ctrl, ctrl.getGui()))) {
        this.hideTooltip(true);
      } else {
        this.showTooltip();
      }
    };
    this.onHideTimeout = () => this.hideTooltip();
    this.onBodyScroll = () => {
      const owner = this.owner;
      if (this.shownParams) {
        if (!this.lastMouseEvent || this.isTooltipFocused()) {
          this.hideTooltip(true);
        } else {
          this.suspendForScroll(this.getTooltipDelay(owner.ctrl, "SwitchShow") ?? 0);
        }
      } else if (owner && !owner.focused && this.scrollResumeDelay == null) {
        this.suspendForScroll(this.showDelay);
      }
    };
    this.onBodyScrollEnd = () => {
      const resumeDelay = this.scrollResumeDelay;
      if (resumeDelay != null) {
        this.scrollResumeDelay = void 0;
        this.showTimeout = window.setTimeout(this.onScrollResumeTimeout, resumeDelay);
      }
    };
    this.onDocumentTouchStart = (event) => {
      const eGui = this.shown?.eGui;
      if (event && (!eGui || !isEventInside(event, event.changedTouches[0], eGui))) {
        this.hideTooltip(true);
      }
    };
    this.onDocumentKeyDown = (event) => {
      const owner = this.owner;
      if (!owner) {
        return;
      }
      const source = getFocusElement(owner.ctrl);
      const shown = this.shown;
      if (event.key === "Escape") {
        if (shown) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (this.isTooltipFocused() && source.isConnected) {
            source.focus({ preventScroll: true });
          }
        }
        this.dismissTooltip();
      } else if (event.key === "Tab" && this.interactionEnabled && shown && isFocusWithin(source)) {
        const elements = _findFocusableElements(shown.eGui);
        const next = event.shiftKey ? elements.at(-1) : elements[0];
        if (next) {
          event.preventDefault();
          event.stopPropagation();
          next.focus();
        }
      }
    };
  }
  postConstruct() {
    this.browserTooltips = !!this.gos.get("enableBrowserTooltips");
    this.addDestroyFunc(this.listenIn(this.beans.eRootDiv));
  }
  destroy() {
    this.dismissTooltip();
    super.destroy();
  }
  /** Routes events from `container`, the root or a styled root mounted on its own; returns the remover. */
  listenIn(container) {
    const listener = (event) => this.handleEvent(event);
    for (const type of SOURCE_EVENTS) {
      container.addEventListener(type, listener, true);
    }
    return () => {
      for (const type of SOURCE_EVENTS) {
        container.removeEventListener(type, listener, true);
      }
    };
  }
  /** Routes events from `element` when outside the root; returns the remover, else undefined. */
  listenOutsideRoot(element) {
    return this.beans.eRootDiv.contains(element) ? void 0 : this.listenIn(element);
  }
  getLocation(ctrl, tooltip) {
    return tooltip.location ?? ctrl.getLocation?.() ?? "UNKNOWN";
  }
  /** An uninitialised feature showing `ctrl`'s tooltip, for its owner to create as a bean. */
  createTooltipFeature(ctrl) {
    return new AgTooltipFeature(ctrl, this.beans);
  }
  /** `ctrl`'s tooltip, destroyed with `owner`. */
  addTooltip(owner, ctrl) {
    return owner.createManagedBean(this.createTooltipFeature(ctrl));
  }
  /** `ctrl`'s tooltip, which its holder destroys. */
  createTooltip(ctrl) {
    return this.beans.context.createBean(this.createTooltipFeature(ctrl));
  }
  registerSource(element, entry) {
    linkSource(element, this.key, "nextTooltipSource", entry);
    const focusElement = entry.ctrl.getFocusElement?.();
    if (focusElement && focusElement !== element) {
      linkSource(focusElement, this.focusKey, "nextFocusSource", entry);
    }
  }
  unregisterSource(element, entry) {
    unlinkSource(element, this.key, "nextTooltipSource", entry);
    const focusElement = entry.ctrl.getFocusElement?.();
    if (focusElement && focusElement !== element) {
      unlinkSource(focusElement, this.focusKey, "nextFocusSource", entry);
    }
    this.hideSourceTooltip(entry, true);
    entry.focused = false;
    entry.dismissed = false;
    disconnectFocusAria(entry);
    const hovered = this.hovered;
    const index = hovered.indexOf(entry);
    if (index >= 0) {
      hovered.splice(index, 1);
    }
  }
  findShowableSource(node) {
    let source = this.getSources(node);
    while (source && !this.canShowTooltip(source)) {
      source = source.nextTooltipSource;
    }
    return source;
  }
  /** The latest source on `node`, linked to the earlier ones. */
  getSources(node) {
    return this.readSources(node);
  }
  handleEvent(event) {
    const type = event.type;
    if (type === "mousemove") {
      this.onMouseMove(event);
      return;
    }
    const target = event.target;
    const routedKey = this.routedKey;
    if (event[routedKey] === target) {
      return;
    }
    event[routedKey] = target;
    switch (type) {
      case "mouseenter":
        this.routeOldestFirst(this.getSources(target), event, target, "nextTooltipSource");
        break;
      case "mouseleave":
        this.onElementLeave(event);
        break;
      default: {
        const focusIn = type === "focusin";
        const isFocus = focusIn || type === "focusout";
        const container = event.currentTarget;
        for (let node = target; node; node = node.parentNode) {
          const entry = focusIn ? this.getSources(node) : this.readSources(node);
          this.routeOldestFirst(entry, event, node, "nextTooltipSource");
          if (isFocus) {
            const focusEntry = node[this.focusKey];
            this.routeOldestFirst(focusEntry, event, node, "nextFocusSource");
          }
          if (node === container) {
            break;
          }
        }
      }
    }
  }
  /** Registration order, as listeners on the element would run: the latest source decides last. */
  routeOldestFirst(entry, event, element, chain) {
    if (!entry) {
      return;
    }
    this.routeOldestFirst(entry[chain], event, element, chain);
    switch (event.type) {
      case "mouseenter":
        this.onSourceEnter(entry, event);
        break;
      case "focusin":
      case "focusout":
        if ((entry.ctrl.getFocusElement?.() ?? element) === element) {
          this.onSourceFocusEvent(entry, event);
        }
        break;
      default:
        this.onSourceInputEvent(entry, event);
    }
  }
  getPopupPositionParams(_position, _params) {
    return void 0;
  }
  getTooltipPosition(_ctrl, _tooltip, _sourceParams, _trigger) {
    return "top-start";
  }
  /** A tooltip describing its element: shown on focus at once and never following the pointer. */
  isAnchoredToElement(ctrl) {
    return !!(ctrl.control || ctrl.sidePlacement);
  }
  getTooltipTrigger(ctrl) {
    if (this.isAnchoredToElement(ctrl)) {
      return "hoverOrFocus";
    }
    const trigger = this.gos.get("tooltipTrigger");
    return trigger === "focus" || trigger === "hoverOrFocus" ? trigger : "hover";
  }
  isTooltipMouseTracking(ctrl) {
    return !this.isAnchoredToElement(ctrl) && !!this.gos.get("tooltipMouseTrack");
  }
  isTooltipPointerAnchored(ctrl) {
    return this.isTooltipMouseTracking(ctrl) || !this.isAnchoredToElement(ctrl) && this.gos.get("tooltipAnchor") === "pointer";
  }
  /** Without `tooltip`, the source has not been resolved for this show yet. */
  getTooltipInteraction(_entry, _tooltip, _sourceParams) {
    return this.gos.get("tooltipInteraction") === true;
  }
  isTooltipAllowed(_ctrl) {
    return true;
  }
  /** Whether a mouse event on the source is one a browser synthesised for a touch. */
  isCompatibilityMouseEvent(_source) {
    return false;
  }
  /** Same value, location, definition and source params as shown; never for a control, named by its state. */
  isTooltipUnchanged(ctrl, tooltip, shownParams) {
    return !ctrl.control && Object.is(tooltip.value, shownParams.value) && this.getLocation(ctrl, tooltip) === shownParams.location && this.getTooltipDefinition(ctrl) === this.shownDefinition && haveSameParams(ctrl, this.shownSourceParams, ctrl.getTooltipParams?.());
  }
  /** What the subclass builds the source's tooltip component from; a refresh compares it by identity. */
  getTooltipDefinition(_ctrl) {
    return void 0;
  }
  getAriaDescription(_ctrl, tooltip) {
    const value = tooltip.value;
    return value != null && typeof value !== "object" && typeof value !== "function" ? String(value) : void 0;
  }
  getTooltipSourceRect(_ctrl, eventSource) {
    return getTooltipSourceRect(eventSource);
  }
  getTooltipFocusShowDelay(ctrl) {
    return this.isAnchoredToElement(ctrl) ? 0 : this.getTooltipDelay(ctrl, "Show");
  }
  getTooltipDelay(ctrl, type) {
    return (type === "Show" ? ctrl.getTooltipShowDelayOverride?.() : void 0) ?? this.gos.get(`tooltip${type}Delay`);
  }
  /** An ancestor scroll has no settle event to resume from, so it dismisses rather than suspends. */
  onAncestorScroll(_event) {
    this.hideTooltip(true);
  }
  canShowTooltip(entry) {
    return this.isTooltipAllowed(entry.ctrl) && this.getTooltipDetails(entry) != null;
  }
  /** Hides the source's tooltip; without `forceHide`, not while the user interacts with it. */
  hideSourceTooltip(entry, forceHide = false, immediate = false) {
    if (this.owner === entry) {
      this.hideTooltip(forceHide, immediate);
    } else if (this.graceSource === entry) {
      this.clearGrace();
    }
  }
  showTooltipOnFocus(entry) {
    if (!isFocusWithin(getFocusElement(entry.ctrl))) {
      return;
    }
    this.setFocused(entry, true);
    if (entry.focused) {
      this.prepareToShowTooltip(entry);
    }
  }
  /** Re-decides which sources focused through the element focused in `node`'s tree show, as their display changed. */
  refreshFocusedSources(node) {
    const active = getActiveElement(node);
    let entry = active?.[this.focusKey];
    for (; entry; entry = entry.nextFocusSource) {
      const display = entry.ctrl.shouldDisplayTooltipOnFocus?.();
      if (display != null) {
        this.setFocused(entry, display);
      }
    }
  }
  /** A tooltip on screen is never updated, so a refresh the service does not find unchanged takes it down. */
  refreshSourceTooltip(entry) {
    if (entry.refreshing) {
      return;
    }
    entry.refreshing = true;
    try {
      const shownParams = this.owner === entry ? this.shownParams : void 0;
      const tooltip = shownParams && this.getTooltipDetails(entry);
      if (!entry.isAlive()) {
        return;
      }
      if (shownParams && !(tooltip && this.isTooltipUnchanged(entry.ctrl, tooltip, shownParams))) {
        const keepVisible = entry.ctrl.keepsVisibleOnRefresh;
        if (keepVisible && this.isHeld(entry)) {
          this.takeDownTooltip(true);
          this.showTimeout = window.setTimeout(this.onShowTimeout);
        } else {
          this.hideSourceTooltip(entry, true, keepVisible);
        }
      }
      if (entry.focused) {
        this.refreshFocusAria(entry, shownParams ? tooltip : this.getTooltipDetails(entry));
      }
    } finally {
      entry.refreshing = false;
    }
  }
  setFocused(entry, focused) {
    const ctrl = entry.ctrl;
    focused = focused && this.isFocusEligible(ctrl);
    if (this.getTooltipTrigger(ctrl) === "hover" || entry.focused === focused) {
      return;
    }
    entry.focused = focused;
    if (focused) {
      if (this.owner === entry && !this.shownParams && this.lastMouseEvent && this.showDelay > 0 && this.getTooltipFocusShowDelay(ctrl) === 0) {
        this.hideTooltip(true);
      }
      this.refreshFocusAria(entry, this.getTooltipDetails(entry));
      this.prepareToShowTooltip(entry);
      return;
    }
    disconnectFocusAria(entry);
    if (this.owner !== entry) {
      return;
    }
    this.connectOwnerAria(entry);
    this.hideWhenInactive(true);
  }
  prepareToShowTooltip(entry, mouseEvent, showDelayOverride) {
    const owner = this.owner;
    if (owner === entry) {
      this.clearLeaveTimeout();
      return;
    }
    const ctrl = entry.ctrl;
    if (entry.dismissed || !entry.isAlive() || !this.isTooltipAllowed(ctrl)) {
      return;
    }
    if (this.graceSource === entry) {
      this.clearGrace();
    }
    const source = ctrl.getGui();
    if (owner) {
      if (mouseEvent && this.isPointerInGap(mouseEvent) || this.isTooltipFocused() || this.isOwnerActiveWithin(owner, source) || // Yield to a later owner on this element while it can show, as findShowableSource prefers the latest.
      isLaterOnElement(owner, entry) && this.canShowTooltip(owner) || (ctrl.control || owner.ctrl.getGui().contains(source)) && !this.canShowTooltip(entry)) {
        return;
      }
    }
    if (!entry.isAlive()) {
      return;
    }
    const previousOwner = this.owner;
    if (previousOwner) {
      this.releaseOwner(false);
    }
    this.owner = entry;
    const lastHide = this.lastHideTime;
    const showType = lastHide != null && Date.now() - lastHide < SHOW_SWITCH_TOOLTIP_DIFF ? "SwitchShow" : "Show";
    const delay = showDelayOverride ?? (mouseEvent ? this.getTooltipDelay(ctrl, showType) : this.getTooltipFocusShowDelay(ctrl));
    this.lastMouseEvent = mouseEvent;
    this.showDelay = Math.max(0, delay ?? 0);
    this.showTimeout = window.setTimeout(this.onShowTimeout, this.showDelay);
    if (!previousOwner) {
      this.addOwnerListeners();
    }
  }
  addOwnerListeners() {
    const listeners = this.ownerListeners;
    listeners.push(
      ...this.addManagedEventListeners({ bodyScroll: this.onBodyScroll, bodyScrollEnd: this.onBodyScrollEnd })
    );
    const doc = _getDocument(this.beans);
    const keydown = this.onDocumentKeyDown;
    doc.addEventListener("keydown", keydown, true);
    listeners.push(
      () => doc.removeEventListener("keydown", keydown, true),
      ..._addManagedElementListeners(this, doc, { touchstart: this.onDocumentTouchStart })
    );
  }
  onSourceEnter(entry, event) {
    const ctrl = entry.ctrl;
    if (this.getTooltipTrigger(ctrl) === "focus" || this.isCompatibilityMouseEvent(ctrl.getGui())) {
      return;
    }
    const fromTouch = event.sourceCapabilities?.firesTouchEvents;
    if (fromTouch) {
      return;
    }
    entry.dismissed = false;
    const hovered = this.hovered;
    if (!hovered.includes(entry)) {
      hovered.push(entry);
    }
    const owner = this.owner;
    if (owner === entry) {
      this.clearLeaveTimeout();
      this.gapDeparture = void 0;
      return;
    }
    const moved = this.updateMousePosition(event);
    if (owner?.focused && !moved && !this.lastMouseEvent) {
      return;
    }
    if (owner && this.isTooltipHoveredOrLeaving()) {
      window.clearTimeout(this.graceTimeout);
      this.graceSource ?? (this.graceSource = entry);
      this.graceTimeout = window.setTimeout(() => {
        const hovered2 = this.hovered;
        const crossed = hovered2.slice(hovered2.indexOf(this.graceSource));
        this.clearGrace();
        for (let i = 0, len = crossed.length; i < len; ++i) {
          this.prepareToShowTooltip(crossed[i], event);
        }
      }, TOOLTIP_LEAVE_DELAY);
    } else {
      this.prepareToShowTooltip(entry, event);
    }
  }
  onElementLeave(event) {
    const element = event.target;
    const related = event.relatedTarget;
    let entry = this.readSources(element);
    if (!entry || element.contains(related)) {
      return;
    }
    const hovered = this.hovered;
    for (; entry; entry = entry.nextTooltipSource) {
      const index = hovered.indexOf(entry);
      if (index < 0) {
        continue;
      }
      hovered.splice(index, 1);
      if (this.graceSource === entry) {
        this.clearGrace();
      }
      if (this.owner === entry) {
        this.startGapCrossing(event, false);
      }
    }
    for (let i = hovered.length - 1; i >= 0; --i) {
      const outer = hovered[i];
      if (outer !== this.owner && outer.ctrl.getGui().contains(related) && !this.hasNestedSource(outer, related) && this.findShowableSource(element)) {
        this.onSourceEnter(outer, event);
      }
    }
  }
  onMouseMove(event) {
    const hovered = this.hovered;
    const inner = hovered.at(-1);
    if (!inner) {
      return;
    }
    let owner = this.owner;
    if (this.updateMousePosition(event) && !this.graceSource && owner && owner !== inner && (owner.focused && !this.lastMouseEvent || this.isTooltipHoveredOrLeaving())) {
      this.prepareToShowTooltip(inner, event);
      owner = this.owner;
    }
    if (owner && this.lastMouseEvent && hovered.includes(owner)) {
      this.lastMouseEvent = event;
      const shown = this.shown;
      if (shown && this.isTooltipMouseTracking(owner.ctrl)) {
        shown.positionQueued = true;
        this.queuePositionTooltip();
      }
    }
  }
  onSourceFocusEvent(entry, event) {
    const ctrl = entry.ctrl;
    if (this.getTooltipTrigger(ctrl) === "hover") {
      return;
    }
    if (event.type === "focusin") {
      const eligible = this.isFocusEligible(ctrl);
      if (eligible) {
        entry.dismissed = false;
      }
      this.setFocused(
        entry,
        eligible && !this.hasNestedSource(entry, event.target) && ctrl.shouldDisplayTooltipOnFocus?.() !== false
      );
      return;
    }
    const related = event.relatedTarget;
    if (!getFocusElement(ctrl).contains(related) || this.hasNestedSource(entry, related)) {
      this.setFocused(entry, false);
    }
  }
  onSourceInputEvent(entry, event) {
    const ctrl = entry.ctrl;
    const type = event.type;
    if (type === "click") {
      if (ctrl.control) {
        this.dismissControlTooltip(entry);
      }
      return;
    }
    const hoverOnly = this.getTooltipTrigger(ctrl) === "hover";
    if (type === "mousedown") {
      if (hoverOnly && !this.isInteractionEnabled(entry)) {
        this.hideSourceTooltip(entry);
      }
      return;
    }
    const key = event.key;
    if (ctrl.control && (key === "Enter" || key === " ")) {
      this.dismissControlTooltip(entry);
    }
    if (hoverOnly && key !== "Tab" && key !== "Escape") {
      this.hideSourceTooltip(entry);
    }
  }
  isInteractionEnabled(entry) {
    if (this.owner !== entry) {
      return this.gos.get("tooltipInteraction") === true;
    }
    return this.shownParams ? this.interactionEnabled : this.getTooltipInteraction(entry);
  }
  dismissControlTooltip(entry) {
    entry.dismissed = true;
    this.hideSourceTooltip(entry, true, true);
    this.setFocused(entry, entry.focused);
  }
  /** The sources on `node`, without creating any. */
  readSources(node) {
    return node[this.key];
  }
  isFocusEligible(ctrl) {
    return !ctrl.control || !!getActiveElement(getFocusElement(ctrl))?.matches(":focus-visible");
  }
  hasNestedSource(entry, target) {
    const source = entry.ctrl.getGui();
    if (!target || !source.contains(target)) {
      return false;
    }
    while (target && target !== source) {
      if (this.findShowableSource(target)) {
        return true;
      }
      target = target.parentNode;
    }
    return false;
  }
  updateMousePosition({ clientX, clientY }) {
    const moved = this.lastMouseX !== clientX || this.lastMouseY !== clientY;
    this.lastMouseX = clientX;
    this.lastMouseY = clientY;
    return moved;
  }
  clearGrace() {
    window.clearTimeout(this.graceTimeout);
    this.graceSource = void 0;
  }
  /** Hides any visible tooltip for the scroll's duration; bodyScrollEnd re-attempts and revalidates the pointer. */
  suspendForScroll(resumeDelay) {
    this.takeDownTooltip(true);
    this.tooltipHovered = false;
    this.scrollResumeDelay = resumeDelay;
  }
  getTooltipDetails(entry) {
    const tooltip = entry.getLatestTooltip();
    const value = tooltip.value;
    if (value == null || value === "" || !entry.isAlive() || entry.ctrl.shouldDisplayTooltip?.(tooltip) === false || !entry.isAlive()) {
      return;
    }
    return tooltip;
  }
  /** A new object on each call, as each goes to user code. */
  getParams(ctrl, tooltip, sourceParams) {
    const params = {
      ...sourceParams,
      location: this.getLocation(ctrl, tooltip),
      value: tooltip.value
    };
    const control = ctrl.control;
    if (control) {
      params.control = control;
    }
    return this.gos.addCommon(
      params
    );
  }
  showTooltip() {
    const owner = this.owner;
    const ctrl = owner.ctrl;
    const instance = ++this.tooltipInstanceCount;
    const tooltip = this.getTooltipDetails(owner);
    const sourceParams = tooltip && ctrl.getTooltipParams?.();
    if (instance !== this.tooltipInstanceCount) {
      return;
    }
    if (!tooltip || owner.focused && isSourceClipped(ctrl.getGui())) {
      this.hideTooltip(true);
      return;
    }
    const params = this.getParams(ctrl, tooltip, sourceParams);
    this.shownParams = params;
    this.shownSourceParams = sourceParams;
    this.shownDefinition = this.getTooltipDefinition(ctrl);
    const position = this.getTooltipPosition(ctrl, tooltip, sourceParams, this.lastMouseEvent ? "hover" : "focus");
    if (instance !== this.tooltipInstanceCount) {
      return;
    }
    this.interactionEnabled = this.getTooltipInteraction(owner, tooltip, sourceParams);
    if (instance !== this.tooltipInstanceCount) {
      return;
    }
    const hideTooltipCallback = () => {
      if (instance !== this.tooltipInstanceCount) {
        return;
      }
      this.hideTooltip(true);
    };
    this.createTooltipComp(ctrl, { ...params, hideTooltipCallback }, tooltip, (comp) => {
      if (instance !== this.tooltipInstanceCount) {
        this.destroyBean(comp);
        return;
      }
      if (owner.focused && isSourceClipped(ctrl.getGui())) {
        this.hideTooltip(true);
        this.destroyBean(comp);
        return;
      }
      this.showComponent(owner, comp, params, position);
    });
  }
  showComponent(owner, comp, params, position) {
    const interactionEnabled = this.interactionEnabled;
    const ariaLabel = interactionEnabled ? this.getLocaleTextFunc()("ariaLabelTooltip", "Tooltip") : void 0;
    if (this.shownParams !== params) {
      this.destroyBean(comp);
      return;
    }
    const ctrl = owner.ctrl;
    const eGui = comp.getGui();
    eGui.id || (eGui.id = `ag-tooltip-${++tooltipIdSequence}`);
    const shown = new ShownTooltip(comp, eGui, position);
    this.shown = shown;
    if (!eGui.classList.contains("ag-tooltip")) {
      eGui.classList.add("ag-tooltip-custom");
    }
    if (this.lastMouseEvent) {
      eGui.classList.add("ag-tooltip-animate");
    }
    if (interactionEnabled) {
      eGui.classList.add("ag-tooltip-interactive");
    }
    if (!eGui.hasAttribute("role")) {
      _setAriaRole(eGui, interactionEnabled ? "dialog" : "tooltip");
    }
    const popup = this.beans.popupSvc?.addPopup({
      eChild: eGui,
      // Showing a tooltip must not reorder the focused dialog underneath it.
      alwaysOnTop: true,
      ariaLabel,
      withoutTooltipSources: true
    });
    shown.destroyPopup = popup?.hideFunc;
    this.positionTooltip(shown);
    if (!owner.focused) {
      this.connectOwnerAria(owner);
    } else if (!owner.focusDescription) {
      this.refreshFocusAria(owner, this.getTooltipDetails(owner));
    }
    if (this.shown !== shown) {
      return;
    }
    const ancestors = /* @__PURE__ */ new Set();
    const onScroll = (event) => this.onAncestorScroll(event);
    for (const element of [ctrl.getGui(), eGui]) {
      let parent = element.parentNode;
      while (parent && !ancestors.has(parent)) {
        ancestors.add(parent);
        shown.listeners.push(...this.addManagedListeners(parent, { scroll: onScroll }));
        parent = parent.parentNode ?? _getShadowHost(parent) ?? null;
      }
    }
    shown.listeners.push(
      _observeResize(this.beans, eGui, () => {
        const size = shown.size;
        if (this.shown !== shown || size?.width === eGui.offsetWidth && size?.height === eGui.offsetHeight) {
          return;
        }
        this.positionTooltip(shown);
      }),
      ..._addManagedElementListeners(this, eGui, {
        mouseenter: () => {
          this.tooltipHovered = true;
          this.gapDeparture = void 0;
          this.clearLeaveTimeout();
        },
        mouseleave: (event) => {
          this.tooltipHovered = false;
          this.startGapCrossing(event, true);
        },
        focusin: () => this.clearLeaveTimeout(),
        focusout: (event) => {
          const next = event.relatedTarget;
          if (!eGui.contains(next) && !getFocusElement(ctrl).contains(next)) {
            this.hideWhenInactive(true);
          }
          this.startHideTimeout();
        }
      }),
      ..._addManagedElementListeners(this, _getDocument(this.beans), {
        mousemove: (event) => {
          if (this.tooltipHovered && !isEventInside(event, event, eGui)) {
            this.tooltipHovered = false;
            this.startGapCrossing(event, true);
          } else if (this.gapDeparture && !this.isPointerInGap(event)) {
            this.gapDeparture = void 0;
            this.hideWhenInactive(true);
          }
        }
      })
    );
    shown.showDispatched = true;
    this.eventSvc.dispatchEvent({ type: "tooltipShow", tooltipGui: eGui, parentGui: ctrl.getGui() });
    this.startHideTimeout();
  }
  isTooltipFocused() {
    const shown = this.shown;
    return this.interactionEnabled && !!shown && isFocusWithin(shown.eGui);
  }
  /** A containing source's attempt must not displace a nested owner that is focused or under the pointer. */
  isOwnerActiveWithin(owner, element) {
    const ctrl = owner.ctrl;
    const focusElement = owner.focused ? getFocusElement(ctrl) : void 0;
    const gui = this.hovered.includes(owner) ? ctrl.getGui() : void 0;
    return (!!focusElement && focusElement !== element && element.contains(focusElement) || !!gui && gui !== element && element.contains(gui)) && this.canShowTooltip(owner);
  }
  isTooltipHoveredOrLeaving() {
    return !!this.shown && (this.tooltipHovered || !!this.gapDeparture || this.leaveTimeout != null);
  }
  /** Records where the pointer left for the gap between source and tooltip, then hides once nothing holds it. */
  startGapCrossing(event, fromTooltip) {
    this.gapDeparture = { x: event.clientX, y: event.clientY, fromTooltip };
    if (!this.isPointerInGap(event)) {
      this.gapDeparture = void 0;
    }
    this.hideWhenInactive(true);
  }
  isPointerInGap(event) {
    const departure = this.gapDeparture;
    const shown = this.shown;
    const ctrl = this.owner?.ctrl;
    return !!departure && !!shown && !!ctrl && isPointInTooltipGap(
      event.clientX,
      event.clientY,
      departure,
      this.getTooltipSourceRect(ctrl, ctrl.getGui()),
      shown.eGui.getBoundingClientRect(),
      shown.position.startsWith("top") || shown.position.startsWith("bottom")
    );
  }
  hideWhenInactive(delayed = false) {
    this.clearLeaveTimeout();
    const owner = this.owner;
    if (delayed && this.shown) {
      this.leaveTimeout = window.setTimeout(() => this.hideWhenInactive(), TOOLTIP_LEAVE_DELAY);
    } else if (owner && !this.isHeld(owner) && !this.isTooltipFocused()) {
      this.hideTooltip();
    }
  }
  isHeld(owner) {
    return owner.focused || this.hovered.includes(owner) || this.tooltipHovered || !!this.gapDeparture;
  }
  /** Hides the tooltip at the user's request, and the source crossed on the way to it stays hidden too. */
  dismissTooltip() {
    this.clearGrace();
    this.hideTooltip(true);
  }
  /** Hides the waiting or showing tooltip; without `forceHide`, not while the user interacts with it. */
  hideTooltip(forceHide, immediate = false) {
    if (!this.owner || !forceHide && this.isTooltipFocused()) {
      return;
    }
    this.releaseOwner(immediate);
    for (const removeListener of this.ownerListeners.splice(0)) {
      removeListener();
    }
  }
  /** Takes down the owner's tooltip and clears what tracks it, keeping the owner listeners. */
  releaseOwner(immediate) {
    this.takeDownTooltip(immediate);
    this.lastMouseEvent = void 0;
    this.scrollResumeDelay = void 0;
    this.tooltipHovered = false;
    this.gapDeparture = void 0;
    this.clearLeaveTimeout();
    this.owner = void 0;
  }
  /** Takes the owner's tooltip off screen, leaving what tracks the pointer and the owner to the caller. */
  takeDownTooltip(immediate) {
    this.tooltipInstanceCount++;
    const shown = this.shown;
    if (shown) {
      this.shown = void 0;
      this.lastHideTime = Date.now();
      shown.undescribe();
      const listeners = shown.listeners;
      for (let i = 0, len = listeners.length; i < len; ++i) {
        listeners[i]();
      }
      const { comp, eGui } = shown;
      eGui.classList.add("ag-tooltip-hiding");
      _setAriaHidden(eGui, true);
      if (immediate) {
        eGui.style.display = "none";
      }
      const context = this.beans.context;
      window.setTimeout(
        () => {
          shown.destroyPopup?.();
          context.destroyBean(comp);
        },
        !immediate && this.lastMouseEvent ? FADE_OUT_TOOLTIP_TIMEOUT : 0
      );
    }
    window.clearTimeout(this.showTimeout);
    window.clearTimeout(this.hideTimeout);
    this.shownParams = void 0;
    this.shownSourceParams = void 0;
    this.shownDefinition = void 0;
    if (shown?.showDispatched) {
      this.eventSvc.dispatchEvent({ type: "tooltipHide", parentGui: this.owner.ctrl.getGui() });
    }
  }
  refreshFocusAria(entry, tooltip) {
    const ctrl = entry.ctrl;
    if (this.owner === entry) {
      this.shown?.undescribe();
    }
    const text = tooltip ? this.getAriaDescription(ctrl, tooltip) : void 0;
    const description = entry.focusDescription;
    if (!text || !entry.isAlive() || text === ctrl.getTooltipAccessibleName?.()) {
      disconnectFocusAria(entry);
      return;
    }
    const source = ctrl.getAriaElement?.() ?? ctrl.getGui();
    if (description?.source === source) {
      description.element.textContent = text;
      return;
    }
    disconnectFocusAria(entry);
    const gui = ctrl.getGui();
    const element = gui.ownerDocument.createElement("div");
    element.id = `ag-tooltip-${++tooltipIdSequence}`;
    element.hidden = true;
    element.textContent = text;
    const root = gui.getRootNode();
    (root === gui.ownerDocument ? gui.ownerDocument.body : root).appendChild(element);
    addAriaDescribedBy(source, element.id);
    entry.focusDescription = { element, source };
  }
  connectOwnerAria(owner) {
    const shown = this.shown;
    if (shown && shown.eGui.textContent !== owner.ctrl.getTooltipAccessibleName?.()) {
      const ctrl = owner.ctrl;
      const source = ctrl.getAriaElement?.() ?? ctrl.getGui();
      addAriaDescribedBy(source, shown.eGui.id);
      shown.describedSource = source;
    }
  }
  positionTooltip(shown) {
    const popupSvc = this.beans.popupSvc;
    const owner = this.owner;
    if (!popupSvc || !owner) {
      return;
    }
    const { gos, lastMouseEvent } = this;
    const ctrl = owner.ctrl;
    const eventSource = ctrl.getGui();
    const ePopup = shown.eGui;
    const params = this.shownParams;
    shown.size = positionPopupForTooltip(popupSvc, {
      ePopup,
      pointer: lastMouseEvent && this.isTooltipPointerAnchored(ctrl) ? lastMouseEvent : void 0,
      position: shown.position,
      offset: gos.get("tooltipOffset"),
      enableRtl: !!gos.get("enableRtl"),
      getSourceRect: () => this.getTooltipSourceRect(ctrl, ctrl.getPositionElement?.() ?? eventSource),
      sidePlacement: ctrl.sidePlacement,
      getGroupRect: () => {
        const group = ctrl.getPositionGroupElement?.();
        return group && this.getTooltipSourceRect(ctrl, group);
      },
      postProcessCallback: (position) => popupSvc.callPostProcessPopup(
        this.getPopupPositionParams(position, params),
        "tooltip",
        ePopup,
        eventSource,
        lastMouseEvent
      )
    });
  }
  startHideTimeout() {
    window.clearTimeout(this.hideTimeout);
    const owner = this.owner;
    const delay = owner ? this.getTooltipDelay(owner.ctrl, "Hide") : void 0;
    this.hideTimeout = delay == null ? void 0 : window.setTimeout(this.onHideTimeout, Math.max(0, delay));
  }
  clearLeaveTimeout() {
    window.clearTimeout(this.leaveTimeout);
    this.leaveTimeout = void 0;
  }
};
var ShownTooltip = class {
  constructor(comp, eGui, position) {
    this.comp = comp;
    this.eGui = eGui;
    this.position = position;
    this.listeners = [];
    this.destroyPopup = void 0;
    this.size = void 0;
    /** The element whose aria-describedby names the tooltip. */
    this.describedSource = void 0;
    this.positionQueued = false;
    this.showDispatched = false;
  }
  undescribe() {
    const source = this.describedSource;
    if (source) {
      this.describedSource = void 0;
      removeAriaDescribedBy(source, this.eGui.id);
    }
  }
};
function linkSource(element, key, chain, entry) {
  const node = element;
  entry[chain] = node[key];
  node[key] = entry;
}
function unlinkSource(element, key, chain, entry) {
  const node = element;
  let source = node[key];
  if (source === entry) {
    node[key] = entry[chain];
  } else {
    while (source && source[chain] !== entry) {
      source = source[chain];
    }
    if (source) {
      source[chain] = entry[chain];
    }
  }
  entry[chain] = void 0;
}
function disconnectFocusAria(entry) {
  const description = entry.focusDescription;
  if (description) {
    entry.focusDescription = void 0;
    removeAriaDescribedBy(description.source, description.element.id);
    description.element.remove();
  }
}
function isFocusWithin(element) {
  return element.contains(getActiveElement(element));
}
function getActiveElement(node) {
  return node.getRootNode().activeElement;
}
function getFocusElement(ctrl) {
  return ctrl.getFocusElement?.() ?? ctrl.getGui();
}
function isEventInside(event, point, element) {
  return element.contains(event.target) || _isElementOnListenerPath(element, event, point);
}
function addAriaDescribedBy(source, id) {
  const ids = _getAriaDescribedBy(source);
  _setAriaDescribedBy(source, ids ? `${ids} ${id}` : id);
}
function haveSameParams(ctrl, shown, latest) {
  if (shown === latest) {
    return true;
  }
  if (!shown || !latest) {
    return false;
  }
  const keys = Object.keys(shown);
  if (keys.length !== Object.keys(latest).length) {
    return false;
  }
  for (let i = 0, len = keys.length; i < len; ++i) {
    const key = keys[i];
    const shownValue = shown[key];
    const latestValue = latest[key];
    if (!(key in latest) || !Object.is(shownValue, latestValue) && !(key === "value" && ctrl.isValueParamUnchanged?.(shownValue, latestValue))) {
      return false;
    }
  }
  return true;
}
function isLaterOnElement(later, earlier) {
  let entry = later.nextTooltipSource;
  while (entry && entry !== earlier) {
    entry = entry.nextTooltipSource;
  }
  return entry === earlier;
}
function removeAriaDescribedBy(source, id) {
  const ids = _getAriaDescribedBy(source)?.split(/\s+/).filter(Boolean);
  if (ids?.includes(id)) {
    _setAriaDescribedBy(source, ids.filter((other) => other !== id).join(" "));
  }
}

// packages/ag-stack/src/utils/bigInt.ts
var _parseBigIntOrNull = (value) => {
  if (typeof value === "bigint") {
    return value;
  }
  let trimmed;
  if (typeof value === "number") {
    trimmed = value;
  } else if (typeof value === "string") {
    trimmed = value.trim();
    if (trimmed === "") {
      return null;
    }
    if (trimmed.endsWith("n")) {
      trimmed = trimmed.slice(0, -1);
    }
    if (!/^[+-]?\d+$/.test(trimmed)) {
      return null;
    }
  }
  if (trimmed == null) {
    return null;
  }
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
};

// packages/ag-stack/src/utils/date.ts
var DATE_TIME_SEPARATOR = "T";
var DATE_TIME_SEPARATOR_REGEXP = new RegExp(`[${DATE_TIME_SEPARATOR} ]`);
var DATE_TIME_REGEXP = new RegExp(
  String.raw`^\d{4}-\d{2}-\d{2}([${DATE_TIME_SEPARATOR} ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)?)?$`
);
function _padStartWidthZeros(value, totalStringSize) {
  return value.toString().padStart(totalStringSize, "0");
}
function _serialiseDate(date, includeTime = true, separator = DATE_TIME_SEPARATOR) {
  if (!date) {
    return null;
  }
  let serialised = [
    _padStartWidthZeros(date.getFullYear(), 4),
    _padStartWidthZeros(date.getMonth() + 1, 2),
    _padStartWidthZeros(date.getDate(), 2)
  ].join("-");
  if (includeTime) {
    serialised += separator + [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => _padStartWidthZeros(part, 2)).join(":");
  }
  return serialised;
}
function _getDateParts(d, includeTime = true) {
  if (!d) {
    return null;
  }
  const dateParts = [
    String(d.getFullYear()),
    _padStartWidthZeros(d.getMonth() + 1, 2),
    _padStartWidthZeros(d.getDate(), 2)
  ];
  if (includeTime) {
    dateParts.push(
      _padStartWidthZeros(d.getHours(), 2),
      `:${_padStartWidthZeros(d.getMinutes(), 2)}`,
      `:${_padStartWidthZeros(d.getSeconds(), 2)}`
    );
  }
  return dateParts;
}
var calculateOrdinal = (value) => {
  if (value > 3 && value < 21) {
    return "th";
  }
  const remainder = value % 10;
  switch (remainder) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
  }
  return "th";
};
var MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function _dateToFormattedString(date, format) {
  if (format == null) {
    return _serialiseDate(date, false);
  }
  const fullYear = _padStartWidthZeros(date.getFullYear(), 4);
  const replace = {
    YYYY: () => fullYear.slice(fullYear.length - 4, fullYear.length),
    YY: () => fullYear.slice(fullYear.length - 2, fullYear.length),
    Y: () => `${date.getFullYear()}`,
    MMMM: () => MONTHS[date.getMonth()],
    MMM: () => MONTHS[date.getMonth()].slice(0, 3),
    MM: () => _padStartWidthZeros(date.getMonth() + 1, 2),
    Mo: () => `${date.getMonth() + 1}${calculateOrdinal(date.getMonth() + 1)}`,
    M: () => `${date.getMonth() + 1}`,
    Do: () => `${date.getDate()}${calculateOrdinal(date.getDate())}`,
    DD: () => _padStartWidthZeros(date.getDate(), 2),
    D: () => `${date.getDate()}`,
    dddd: () => DAYS[date.getDay()],
    ddd: () => DAYS[date.getDay()].slice(0, 3),
    dd: () => DAYS[date.getDay()].slice(0, 2),
    do: () => `${date.getDay()}${calculateOrdinal(date.getDay())}`,
    d: () => `${date.getDay()}`
  };
  const regexp = new RegExp(Object.keys(replace).join("|"), "g");
  return format.replace(regexp, (match) => {
    if (match in replace) {
      return replace[match]();
    }
    return match;
  });
}
function _isValidDate(value, bailIfInvalidTime = false) {
  return !!_parseDateTimeFromString(value, bailIfInvalidTime);
}
function _isValidDateTime(value) {
  return _isValidDate(value, true);
}
function _parseDateTimeFromString(value, bailIfInvalidTime = false, skipValidation) {
  if (!value) {
    return null;
  }
  if (!skipValidation && !DATE_TIME_REGEXP.test(value)) {
    return null;
  }
  const [dateStr, timeStr] = value.split(DATE_TIME_SEPARATOR_REGEXP);
  if (!dateStr) {
    return null;
  }
  const fields = dateStr.split("-").map((f) => Number.parseInt(f, 10));
  if (fields.filter((f) => !Number.isNaN(f)).length !== 3) {
    return null;
  }
  const [year, month, day] = fields;
  const date = new Date(year, month - 1, day);
  if (year >= 0 && year < 100) {
    date.setFullYear(year, month - 1, day);
  }
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  if (!timeStr && bailIfInvalidTime) {
    return null;
  }
  if (!timeStr || timeStr === "00:00:00") {
    return date;
  }
  const [hours, minutes, seconds] = timeStr.split(":").map((part) => Number.parseInt(part, 10));
  if (hours >= 0 && hours < 24) {
    date.setHours(hours);
  } else if (bailIfInvalidTime) {
    return null;
  }
  if (minutes >= 0 && minutes < 60) {
    date.setMinutes(minutes);
  } else if (bailIfInvalidTime) {
    return null;
  }
  if (seconds >= 0 && seconds < 60) {
    date.setSeconds(seconds);
  } else if (bailIfInvalidTime) {
    return null;
  }
  return date;
}
var MS_PER_DAY = 864e5;
var MAX_LOCAL_OFFSET_SPAN = 2 * MS_PER_DAY;
var EPOCH_DAY = 719528;
var DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
var DAYS_BEFORE_MONTH = [0, 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
var CHAR_0 = 48;
var CHAR_HYPHEN = 45;
var CHAR_PLUS = 43;
var CHAR_COLON = 58;
var CHAR_DOT = 46;
var CHAR_SPACE = 32;
var CHAR_T = 84;
var CHAR_Z = 90;
var lastRead = { year: 0, month: 0, day: 0, hours: 0, minutes: 0, seconds: 0, ms: 0, local: false };
function digitAt(value, index) {
  const digit = value.charCodeAt(index) - CHAR_0;
  return digit >= 0 && digit <= 9 ? digit : -1;
}
function readNumber(value, start, length) {
  let result = 0;
  for (let i = start, end = start + length; i < end; ++i) {
    const digit = digitAt(value, i);
    if (digit < 0) {
      return -1;
    }
    result = result * 10 + digit;
  }
  return result;
}
function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}
function readDateTime(value) {
  lastRead.local = false;
  const length = value.length;
  if (length < 10 || value.charCodeAt(4) !== CHAR_HYPHEN || value.charCodeAt(7) !== CHAR_HYPHEN) {
    return Number.NaN;
  }
  const year = readNumber(value, 0, 4);
  const month = readNumber(value, 5, 2);
  const day = readNumber(value, 8, 2);
  if (year < 0 || month < 1 || month > 12 || day < 1) {
    return Number.NaN;
  }
  const leapYear = isLeapYear(year);
  if (day > DAYS_IN_MONTH[month] + (month === 2 && leapYear ? 1 : 0)) {
    return Number.NaN;
  }
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  let ms = 0;
  let offsetMinutes = 0;
  let local = true;
  if (length > 10) {
    const separator = value.charCodeAt(10);
    if (separator !== CHAR_T && separator !== CHAR_SPACE || value.charCodeAt(13) !== CHAR_COLON) {
      return Number.NaN;
    }
    hours = readNumber(value, 11, 2);
    minutes = readNumber(value, 14, 2);
    if (hours < 0 || minutes < 0) {
      return Number.NaN;
    }
    let i = 16;
    if (value.charCodeAt(i) === CHAR_COLON) {
      seconds = readNumber(value, i + 1, 2);
      if (seconds < 0) {
        return Number.NaN;
      }
      i += 3;
    }
    if (value.charCodeAt(i) === CHAR_DOT) {
      let digits = 0;
      for (let digit = digitAt(value, ++i); digit >= 0; digit = digitAt(value, ++i)) {
        if (digits++ < 3) {
          ms = ms * 10 + digit;
        }
      }
      if (digits === 0) {
        return Number.NaN;
      }
      for (; digits < 3; digits++) {
        ms *= 10;
      }
    }
    if (i < length) {
      const designator = value.charCodeAt(i);
      if (designator === CHAR_Z) {
        i++;
      } else if (designator === CHAR_PLUS || designator === CHAR_HYPHEN) {
        const offsetHours = readNumber(value, i + 1, 2);
        i += 3;
        let offsetMins = 0;
        if (i < length) {
          if (value.charCodeAt(i) === CHAR_COLON) {
            i++;
          }
          offsetMins = readNumber(value, i, 2);
          i += 2;
        }
        if (offsetHours < 0 || offsetMins < 0) {
          return Number.NaN;
        }
        offsetMinutes = (designator === CHAR_PLUS ? 1 : -1) * (offsetHours * 60 + offsetMins);
      }
      if (i !== length) {
        return Number.NaN;
      }
      local = false;
    }
    if (hours >= 24) {
      hours = 0;
    }
    if (minutes >= 60) {
      minutes = 0;
    }
    if (seconds >= 60) {
      seconds = 0;
    }
  }
  lastRead.year = year;
  lastRead.month = month;
  lastRead.day = day;
  lastRead.hours = hours;
  lastRead.minutes = minutes;
  lastRead.seconds = seconds;
  lastRead.ms = ms;
  lastRead.local = local;
  const priorYear = year - 1;
  const leapDaysBefore = Math.floor(priorYear / 4) - Math.floor(priorYear / 100) + Math.floor(priorYear / 400) + 1;
  const epochDay = year * 365 + leapDaysBefore + DAYS_BEFORE_MONTH[month] + (month > 2 && leapYear ? 1 : 0) + day - 1 - EPOCH_DAY;
  return epochDay * MS_PER_DAY + ((hours * 60 + minutes - offsetMinutes) * 60 + seconds) * 1e3 + ms;
}
function lastReadLocalInstant() {
  const { year, month, day, hours, minutes, seconds, ms } = lastRead;
  const date = new Date(year, month - 1, day, hours, minutes, seconds, ms);
  if (year < 100) {
    date.setFullYear(year, month - 1, day);
  }
  return date.getTime();
}
function _parseDateTimeInstant(value) {
  if (typeof value !== "string") {
    return Number.NaN;
  }
  const time = readDateTime(value);
  return lastRead.local ? lastReadLocalInstant() : time;
}
function _compareDateTimeInstants(valueA, valueB) {
  if (valueA === valueB) {
    return 0;
  }
  let timeA = readDateTime(valueA);
  const localA = lastRead.local;
  let timeB = readDateTime(valueB);
  const localB = lastRead.local;
  const bothDates = valueA.length === 10 && valueB.length === 10;
  if ((localA || localB) && !bothDates && Math.abs(timeA - timeB) <= MAX_LOCAL_OFFSET_SPAN) {
    if (localB) {
      timeB = lastReadLocalInstant();
    }
    if (localA) {
      readDateTime(valueA);
      timeA = lastReadLocalInstant();
    }
  }
  return _defaultComparator(timeA, timeB);
}

// packages/ag-stack/src/utils/download.ts
function _downloadFile(fileName, content) {
  const win = document.defaultView ?? window;
  if (!win) {
    return;
  }
  const element = document.createElement("a");
  const url = win.URL.createObjectURL(content);
  element.setAttribute("href", url);
  element.setAttribute("download", fileName);
  element.style.display = "none";
  document.body.appendChild(element);
  element.dispatchEvent(
    new MouseEvent("click", {
      bubbles: false,
      cancelable: true,
      view: win
    })
  );
  element.remove();
  win.setTimeout(() => {
    win.URL.revokeObjectURL(url);
  }, 0);
}

// packages/ag-stack/src/utils/function.ts
var doOnceSet = /* @__PURE__ */ new Set();
var _doOnce = (func, key) => {
  if (!doOnceSet.has(key)) {
    doOnceSet.add(key);
    func();
  }
};
_doOnce._set = doOnceSet;
var batchedCallsSetTimeout = {
  pending: false,
  funcs: []
};
var batchedCallsRaf = {
  pending: false,
  funcs: []
};
function _batchCall(func, mode = "setTimeout", beans) {
  const batch = mode === "raf" ? batchedCallsRaf : batchedCallsSetTimeout;
  batch.funcs.push(func);
  if (batch.pending) {
    return;
  }
  batch.pending = true;
  const runBatch = () => {
    const funcsCopy = batch.funcs.slice();
    batch.funcs.length = 0;
    batch.pending = false;
    let firstError;
    let failed = false;
    for (let i = 0, len = funcsCopy.length; i < len; ++i) {
      try {
        funcsCopy[i]();
      } catch (e) {
        if (!failed) {
          failed = true;
          firstError = e;
        }
      }
    }
    if (failed) {
      throw firstError;
    }
  };
  if (mode === "raf") {
    _requestAnimationFrame(beans, runBatch);
  } else {
    window.setTimeout(runBatch, 0);
  }
}
function _throttle(func, wait) {
  let previousCall = 0;
  return function(...args) {
    const context = this;
    const currentCall = Date.now();
    if (currentCall - previousCall < wait) {
      return;
    }
    previousCall = currentCall;
    func.apply(context, args);
  };
}

// packages/ag-stack/src/utils/fuzzyMatch.ts
function _fuzzySuggestions(params) {
  const { inputValue, allSuggestions, hideIrrelevant, maxSuggestions } = params;
  let thisSuggestions = (allSuggestions ?? []).map(
    (text, idx) => ({
      value: text,
      relevance: _getLevenshteinSimilarityDistance(inputValue, text),
      idx
    })
  );
  thisSuggestions.sort((a, b) => a.relevance - b.relevance);
  if (hideIrrelevant) {
    thisSuggestions = thisSuggestions.filter(
      (suggestion) => suggestion.relevance < Math.max(suggestion.value.length, inputValue.length)
    );
  }
  if (maxSuggestions != null && maxSuggestions > 0) {
    thisSuggestions = thisSuggestions.slice(0, maxSuggestions);
  }
  const values = [];
  const indices = [];
  for (const suggestion of thisSuggestions) {
    values.push(suggestion.value);
    indices.push(suggestion.idx);
  }
  return { values, indices };
}
function _getLevenshteinSimilarityDistance(source, target) {
  const sourceLength = source.length;
  const targetLength = target.length;
  if (targetLength === 0) {
    return sourceLength ? sourceLength : 0;
  }
  let inputLower = source.toLocaleLowerCase();
  let targetLower = target.toLocaleLowerCase();
  let swapTmp;
  if (sourceLength > 0) {
    const substringPos = targetLower.indexOf(inputLower);
    if (substringPos >= 0) {
      return substringPos * 0.01;
    }
  }
  if (source.length < target.length) {
    swapTmp = targetLower;
    targetLower = inputLower;
    inputLower = swapTmp;
    swapTmp = target;
    target = source;
    source = swapTmp;
  }
  let previousRow = new Uint16Array(targetLength + 1);
  let currentRow = new Uint16Array(targetLength + 1);
  for (let j = 0; j <= targetLength; j++) {
    previousRow[j] = j;
  }
  let secondaryScore = 0;
  const earlyMatchLimit = sourceLength / 2 - 10;
  for (let i = 1; i <= sourceLength; i++) {
    const inputChar = source[i - 1];
    const inputCharLower = inputLower[i - 1];
    currentRow[0] = i;
    for (let j = 1; j <= targetLength; j++) {
      const targetChar = target[j - 1];
      const targetCharLower = targetLower[j - 1];
      if (inputCharLower !== targetCharLower) {
        const insertCost = currentRow[j - 1];
        const deleteCost = previousRow[j];
        const replaceCost = previousRow[j - 1];
        let cost = insertCost < deleteCost ? insertCost : deleteCost;
        if (replaceCost < cost) {
          cost = replaceCost;
        }
        currentRow[j] = cost + 1 | 0;
        continue;
      }
      secondaryScore++;
      if (inputChar === targetChar) {
        secondaryScore++;
      }
      if (i > 1 && j > 1) {
        const prevSourceChar = source[i - 2];
        const prevSourceCharLower = inputLower[i - 2];
        const prevTargetChar = target[j - 2];
        const prevTargetCharLower = targetLower[j - 2];
        if (prevSourceCharLower === prevTargetCharLower) {
          secondaryScore++;
          if (prevSourceChar === prevTargetChar) {
            secondaryScore++;
          }
        }
      }
      if (i < earlyMatchLimit) {
        secondaryScore++;
      }
      currentRow[j] = previousRow[j - 1];
    }
    swapTmp = previousRow;
    previousRow = currentRow;
    currentRow = swapTmp;
  }
  return previousRow[targetLength] / (secondaryScore + 1);
}

// packages/ag-stack/src/utils/typeAhead.ts
var DEFAULT_TYPE_AHEAD_TIMEOUT_MS = 1e3;
var normaliseForTypeAhead = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
var AgTypeAhead = class {
  constructor(timeoutMs = DEFAULT_TYPE_AHEAD_TIMEOUT_MS) {
    this.timeoutMs = timeoutMs;
    this.typedText = "";
    this.lastTypedTime = 0;
  }
  isActive() {
    return this.typedText !== "" && Date.now() - this.lastTypedTime <= this.timeoutMs;
  }
  reset() {
    this.typedText = "";
  }
  /**
   * A repeated character cycles through the options starting with it; other text matches the first option starting with it.
   * @param typedAt When the key was pressed, for a key applied later than that, such as one held until options load.
   * @returns The index of the matching option, `-1` when none matches, or `null` when the key types no text.
   */
  type(char, optionCount, getOptionText, highlightedIndex, typedAt = Date.now()) {
    const typedChar = normaliseForTypeAhead(char);
    if (typedChar === "") {
      return null;
    }
    const isContinuing = this.typedText !== "" && typedAt - this.lastTypedTime <= this.timeoutMs;
    const typedText = (isContinuing ? this.typedText : "") + typedChar;
    this.typedText = typedText;
    this.lastTypedTime = typedAt;
    const firstChar = typedText[0];
    const isCycling = typedText === firstChar.repeat(typedText.length);
    const searchText = isCycling ? firstChar : typedText;
    const startIdx = isCycling ? highlightedIndex + 1 : 0;
    for (let i = 0; i < optionCount; ++i) {
      const idx = (startIdx + i) % optionCount;
      const optionText = normaliseForTypeAhead(String(getOptionText(idx) ?? "").trimStart());
      if (optionText.startsWith(searchText)) {
        return idx;
      }
    }
    return -1;
  }
};

// packages/ag-stack/src/utils/keyboard.ts
function _isEventFromPrintableCharacter(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  const printableCharacter = event.key?.length === 1;
  return printableCharacter;
}
var _SpaceKeyAction = class {
  constructor() {
    this.pending = null;
  }
  /**
   * Call from a Space `keydown` handler in place of acting. Always prevents the default, which stops the page
   * scrolling and any native control toggling as well; held-key repeats only do that.
   */
  arm(keydown, action) {
    keydown.preventDefault();
    if (!keydown.repeat) {
      this.pending = { target: keydown.target, action };
    }
  }
  onKeyUp(keyup) {
    if (keyup.key !== KeyCode.SPACE) {
      return;
    }
    const { pending } = this;
    this.pending = null;
    if (pending?.target === keyup.target) {
      keyup.preventDefault();
      pending.action();
    }
  }
  disarm() {
    this.pending = null;
  }
};
function _addSpaceKeyAction(bean, element) {
  const spaceKeyAction = new _SpaceKeyAction();
  _addManagedElementListeners(bean, element, {
    keyup: (e) => spaceKeyAction.onKeyUp(e),
    focusout: () => spaceKeyAction.disarm()
  });
  return spaceKeyAction;
}

// packages/ag-stack/src/utils/number.ts
function _clamp(value, min, max) {
  return Math.max(min, Math.min(value, max));
}

// packages/ag-stack/src/utils/value.ts
function _getValueUsingDotField(data, field) {
  const fields = field.split(".");
  let currentObject = data;
  for (let i = 0; i < fields.length; i++) {
    if (currentObject == null) {
      return void 0;
    }
    currentObject = currentObject[fields[i]];
  }
  return currentObject;
}
export {
  AgAbstractBean,
  AgAbstractComponent,
  AgContext,
  AgInnerComponentFeature,
  AgManagedFocusFeature,
  AgPopupComponent,
  AgPositionableFeature,
  AgPromise,
  AgTabGuardComp,
  AgTabGuardCtrl,
  AgTabGuardFeature,
  AgTooltipComponent,
  AgTooltipFeature,
  AgTypeAhead,
  AutoScrollService,
  BaseAriaAnnouncementService,
  BaseDragAndDropService,
  BaseDragService,
  BaseEnvironment,
  BaseEventService,
  BasePopupService,
  BaseRegistry,
  BaseTooltipService,
  ComponentInstanceGuard,
  CssClassManager,
  Direction,
  FAST_TEST_TIMINGS,
  FOCUS_MANAGED_CLASS,
  FORM_FIELD_SELECTOR,
  KeyCode,
  LocalEventService,
  MONTHS,
  PartImpl,
  RefPlaceholder,
  TabGuardClassNames,
  ThemeImpl,
  TouchListener,
  _STATIC_CSS_INHERIT_CLASS,
  _STATIC_CSS_THEME_CLASS,
  _STATIC_CSS_THEME_DEFAULT_PARTS,
  _SpaceKeyAction,
  _addManagedElementListeners,
  _addOrRemoveAttribute,
  _addSpaceKeyAction,
  _addStylesToElement,
  _anchorElementToMouseMoveEvent,
  _areEqual,
  _areEventsNear,
  _asThemeImpl,
  _batchCall,
  _camelCaseToHumanText,
  _clamp,
  _clearElement,
  _compareDateTimeInstants,
  computeAlignedPosition as _computeAlignedPosition,
  _createAgElement,
  _createStyledRootElements,
  _dateToFormattedString,
  _debounce,
  _defaultComparator,
  _doOnce,
  _downloadFile,
  _ensureDomOrder,
  _escapeString,
  _exists,
  _fillLocaleTokens,
  findBestPlacement as _findBestPlacement,
  _findFocusableElements,
  _findNextFocusableElement,
  _findTabbableParent,
  fitsWithinBounds as _fitsWithinBounds,
  _flatten,
  _focusInto,
  _focusIntoTabbableFirst,
  _formatSize,
  _fuzzySuggestions,
  _getAbsoluteHeight,
  _getAbsoluteWidth,
  _getActiveDomElement,
  _getAriaCheckboxStateName,
  _getAriaDescribedBy,
  _getAriaLabel,
  _getAriaLabelWithState,
  _getAriaPosInSet,
  _getDateParts,
  _getDeepActiveElement,
  _getDocument,
  getEffectivePlacements as _getEffectivePlacements,
  _getElementRootNode,
  _getFirstActiveTouch,
  _getInnerHeight,
  _getInnerWidth,
  _getLocaleTextFromFunc,
  _getLocaleTextFromMap,
  _getLocaleTextFunc,
  _getLocaleTokenTemplate,
  _getMaxDivHeight,
  _getOwn,
  _getPageBody,
  getRectSize as _getRectSize,
  _getRootNode,
  _getScrollLeft,
  _getTabIndex,
  _getTabOrderedElements,
  getTooltipPositions as _getTooltipPositions,
  _getValueUsingDotField,
  _getVerticalPaddingAndBorder,
  _getWindow,
  _hasOwn,
  _indexMap,
  _initDetachedStyledRoot,
  _initStyledRoot,
  _initStyledRootFromInnerOfThreeElements,
  _isBrowserFirefox,
  _isBrowserSafari,
  _isComponent,
  _isElementChildOfClass,
  _isElementInEventPath,
  _isElementOnListenerPath,
  _isElementOverflowingCallback,
  _isEventFromPrintableCharacter,
  _isEventFromThisInstance,
  _isEventSupported,
  _isExpressionString,
  _isFocusableFormField,
  _isHorizontalScrollShowing,
  _isIOSUserAgent,
  _isInDOM,
  _isKeyboardMode,
  _isMacOsUserAgent,
  _isNodeOrElement,
  _isNothingFocused,
  _isPromise,
  _isRealCssEngine,
  _isStaticCssTheme,
  _isStringLargerThan,
  isTooltipPosition as _isTooltipPosition,
  _isValidDate,
  _isValidDateTime,
  _isVerticalScrollShowing,
  _isVisible,
  _jsonEquals,
  _last,
  _loadTemplate,
  _makeNull,
  _missing,
  _moveInArray,
  _normaliseQwertyAzerty,
  _observeIntersection,
  _observeResize,
  _parseBigIntOrNull,
  _parseDateTimeFromString,
  _parseDateTimeInstant,
  _placeCaretAtEnd,
  _pushToMapArray,
  _radioCssClass,
  _registerKeyboardFocusEvents,
  _removeAllFromArray,
  _removeAriaExpanded,
  _removeAriaSort,
  _removeFromArray,
  _removeFromParent,
  _requestAnimationFrame,
  _resetKeyboardMode,
  _reuseArrayIfEqual,
  _scrollHorizontallyToShow,
  _serialiseDate,
  _setAriaActiveDescendant,
  _setAriaAutoComplete,
  _setAriaChecked,
  _setAriaColCount,
  _setAriaColIndex,
  _setAriaColSpan,
  _setAriaControls,
  _setAriaControlsAndLabel,
  _setAriaDescribedBy,
  _setAriaDisabled,
  _setAriaExpanded,
  _setAriaHasPopup,
  _setAriaHidden,
  _setAriaInvalid,
  _setAriaLabel,
  _setAriaLabelledBy,
  _setAriaLevel,
  _setAriaLive,
  _setAriaMultiSelectable,
  _setAriaOrientation,
  _setAriaPosInSet,
  _setAriaPressed,
  _setAriaReadOnly,
  _setAriaRole,
  _setAriaRowCount,
  _setAriaRowIndex,
  _setAriaRowSpan,
  _setAriaSelected,
  _setAriaSetSize,
  _setAriaSort,
  _setDisabled,
  _setDisplayed,
  _setDomChildOrder,
  _setElementWidth,
  _setFixedHeight,
  _setFixedWidth,
  _setScrollLeft,
  _setStyleInjectionEnabledForTesting,
  _setVisible,
  _splitBracketed,
  _staticCssGridFile,
  _staticCssIconSetFile,
  _staticCssPartName,
  _symmetricDiff,
  _themePartClass,
  _themePartFeatures,
  _themePartOverrideClass,
  _throttle,
  _throttleToFrame,
  _throwErrors,
  toRelativeRect as _toRelativeRect,
  _toString,
  _toStringOrNull,
  _translate,
  _translateTokens,
  accentColor,
  accentMix,
  addTempEventHandlers,
  backgroundColor,
  clearTempEventHandlers,
  colorValueToCss,
  createBeanGraph,
  createBeanList,
  createPart,
  createSharedTheme,
  defaultFontFamily,
  defaultLightColorSchemeParams,
  defaultMonospaceFontFamily,
  fontFamilyValueToCss,
  fontWeightValueToCss,
  foregroundBackgroundMix,
  foregroundColor,
  foregroundHeaderBackgroundMix,
  foregroundMix,
  getParamType,
  imageValueToCss,
  paramToVariableName,
  paramValueToCss,
  preventEventDefault,
  sharedDefaults,
  staticCssTheme
};
