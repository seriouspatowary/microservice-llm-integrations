import type { Response } from "express";


export interface PaginationMeta {
     page: number;
     limit: number;
     total: number;
     totalPages: number;

}


export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  pagination?: PaginationMeta;
}


export function sendResponse<T>(
    res: Response,
    statusCode: number,
    message: string,
    data?: T,
    pagination?: PaginationMeta
):void{

    const response : ApiResponse<T> = {
        success:true,
        message
    }

    if(data !== undefined){
        response.data = data;
    }

    if(pagination !== undefined){
      response.pagination = pagination;
    }

    res.status(statusCode).json(response);
}