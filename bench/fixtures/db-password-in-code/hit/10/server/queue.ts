import amqp from 'amqplib';
export const connect = () => amqp.connect('amqps://mqadmin:oTYfBK332511@rattlesnake.rmq.cloudamqp.com/vhost');
