import {
  createPointCloudWorkerRenderer,
  type PointCloudWorkerReply,
  type PointCloudWorkerRequest,
} from './pointCloudWorkerProtocol';

const worker = self as unknown as {
  onmessage: (event: MessageEvent<PointCloudWorkerRequest>) => void;
  onmessageerror: () => void;
  postMessage: (message: PointCloudWorkerReply, transfer: Transferable[]) => void;
};

const render = createPointCloudWorkerRenderer((reply, transfer) => worker.postMessage(reply, transfer));
worker.onmessage = ({ data }) => render(data);
worker.onmessageerror = () => worker.postMessage({ type: 'error', message: 'Invalid rendering request' }, []);
