import type {
    IHeaderGroupParams,
    IHeaderParams,
    IInnerHeaderComponent,
    IInnerHeaderGroupComponent,
} from 'ag-grid-community';

import { CustomComponentWrapper } from './customComponentWrapper';
import type { CustomInnerHeaderGroupProps, CustomInnerHeaderProps } from './interfaces';

/** The column and the column group inner header params. */
type InnerHeaderParams = IHeaderParams | IHeaderGroupParams;

export class InnerHeaderComponentWrapper
    extends CustomComponentWrapper<InnerHeaderParams, CustomInnerHeaderProps | CustomInnerHeaderGroupProps, object>
    implements IInnerHeaderComponent, IInnerHeaderGroupComponent
{
    public refresh(params: InnerHeaderParams): boolean {
        this.sourceParams = params;
        this.refreshProps();
        return true;
    }
}
