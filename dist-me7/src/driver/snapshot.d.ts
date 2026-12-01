export interface AXValue {
    type?: string;
    value?: unknown;
}
export interface AXProperty {
    name: string;
    value: AXValue;
}
export interface AXNode {
    nodeId: string;
    ignored?: boolean;
    role?: AXValue;
    name?: AXValue;
    value?: AXValue;
    properties?: AXProperty[];
    childIds?: string[];
    parentId?: string;
    backendDOMNodeId?: number;
}
export interface Snapshot {
    text: string;
    refs: Map<string, number>;
}
export declare function buildSnapshot(axNodes: AXNode[]): Snapshot;
