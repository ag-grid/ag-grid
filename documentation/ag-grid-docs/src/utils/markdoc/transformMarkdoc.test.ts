import Markdoc from '@markdoc/markdoc';

import { transformMarkdoc } from './transformMarkdoc';

describe('transformMarkdoc', () => {
    it('renders enterprise icons', () => {
        const framework = 'javascript';
        const markdocContent = 'enterprise: {% enterpriseIcon /%}';
        const { renderTree } = transformMarkdoc({ framework, markdocContent });

        expect(renderTree).toMatchInlineSnapshot(`
          Tag {
            "$$mdtype": "Tag",
            "attributes": {},
            "children": [
              Tag {
                "$$mdtype": "Tag",
                "attributes": {},
                "children": [
                  "enterprise: ",
                  Tag {
                    "$$mdtype": "Tag",
                    "attributes": {},
                    "children": [],
                    "name": {
                      "namedExport": "EnterpriseIcon",
                      "path": "../../external/ag-website-shared/src/components/icon/EnterpriseIcon",
                      "type": "local",
                      Symbol(@astrojs/markdoc/component-config): true,
                    },
                  },
                ],
                "name": "p",
              },
            ],
            "name": "article",
          }
        `);
    });

    it('renders links', () => {
        const framework = 'javascript';
        const markdocContent = '[AG Grid](https://www.ag-grid.com/)';
        const { renderTree } = transformMarkdoc({ framework, markdocContent });

        expect(renderTree).toMatchInlineSnapshot(`
          Tag {
            "$$mdtype": "Tag",
            "attributes": {},
            "children": [
              Tag {
                "$$mdtype": "Tag",
                "attributes": {},
                "children": [
                  Tag {
                    "$$mdtype": "Tag",
                    "attributes": {
                      "href": "https://www.ag-grid.com/",
                    },
                    "children": [
                      "AG Grid",
                    ],
                    "name": "a",
                  },
                ],
                "name": "p",
              },
            ],
            "name": "article",
          }
        `);
    });

    it('partialRenderTree strips out document and paragraph tags', () => {
        const framework = 'javascript';
        const markdocContent = '**hello**';
        const { renderTree, partialRenderTree } = transformMarkdoc({ framework, markdocContent });

        expect(renderTree).toMatchInlineSnapshot(`
          Tag {
            "$$mdtype": "Tag",
            "attributes": {},
            "children": [
              Tag {
                "$$mdtype": "Tag",
                "attributes": {},
                "children": [
                  Tag {
                    "$$mdtype": "Tag",
                    "attributes": {},
                    "children": [
                      "hello",
                    ],
                    "name": "strong",
                  },
                ],
                "name": "p",
              },
            ],
            "name": "article",
          }
        `);
        expect(partialRenderTree).toMatchInlineSnapshot(`
          [
            Tag {
              "$$mdtype": "Tag",
              "attributes": {},
              "children": [
                "hello",
              ],
              "name": "strong",
            },
          ]
        `);
    });

    it('renders react without outer document/p wrapper', () => {
        const framework = 'javascript';
        const markdocContent = 'hello';
        const { MarkdocContent } = transformMarkdoc({ framework, markdocContent });

        expect(MarkdocContent()).toMatchInlineSnapshot(`
          <React.Fragment>
            hello
          </React.Fragment>
        `);
    });

    it('marks framework-relative links in inline content, so they can follow the visitor framework', () => {
        const markdocContent =
            '[Enterprise](./community-vs-enterprise/), [Vue](/vue-data-grid/getting-started/) and [AG Grid](https://www.ag-grid.com/)';
        const { renderTree, partialRenderTree } = transformMarkdoc({ framework: 'react', markdocContent });

        expect(Markdoc.renderers.html(partialRenderTree)).toBe(
            '<a href="/react-data-grid/community-vs-enterprise/" data-framework-link="true">Enterprise</a>, ' +
                '<a href="/vue-data-grid/getting-started/">Vue</a> and <a href="https://www.ag-grid.com/">AG Grid</a>'
        );
        // Full documents are rendered for a page that already has its framework in the URL
        expect(Markdoc.renderers.html(renderTree)).not.toContain('data-framework-link');
    });

    it('substitutes the AG Studio site URL in a link href', () => {
        const markdocContent =
            'See {% link href="{% $PRODUCTION_STUDIO_SITE_URL %}/analysts/cross-filtering/" %}AG Studio{% /link %}';
        const { partialRenderTree } = transformMarkdoc({ framework: 'react', markdocContent });

        expect(Markdoc.renderers.html(partialRenderTree)).toBe(
            'See <a href="https://www.ag-grid.com/studio/analysts/cross-filtering/">AG Studio</a>'
        );
    });

    it("substitutes the page's framework in a link href", () => {
        const markdocContent =
            'See {% link href="{% $PRODUCTION_STUDIO_SITE_URL %}/{% $framework %}/server-side-data/" %}AG Studio{% /link %}';
        const { partialRenderTree } = transformMarkdoc({ framework: 'vue', markdocContent });

        expect(Markdoc.renderers.html(partialRenderTree)).toBe(
            'See <a href="https://www.ag-grid.com/studio/vue/server-side-data/">AG Studio</a>'
        );
    });
});
